import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Runtime } from "./drive.ts";
import type { Reply } from "./types.ts";

// Code whose behaviour the evaluation measures. Hashed so results name exactly what ran.
const measured = ["apps/web/generator.ts", "apps/web/server", "packages/runtime/src"];

function files(repo: string): string[] {
  return measured
    .flatMap((path) =>
      statSync(join(repo, path)).isDirectory()
        ? readdirSync(join(repo, path)).map((name) => path + "/" + name)
        : [path],
    )
    .filter((path) => path.endsWith(".ts") && !path.endsWith(".test.ts"))
    .sort();
}

// `label` names snapshots without git metadata, such as a `git archive` extract.
export function revision(repo: string, label?: string) {
  const hash = createHash("sha256");
  for (const file of files(repo)) hash.update(file + "\0" + readFileSync(join(repo, file)));
  const sources = hash.digest("hex").slice(0, 16);
  if (label) return { commit: label, dirty: false, sources };
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  return {
    commit: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain", "--", ...measured) !== "",
    sources,
  };
}

export type Endpoint = {
  origin: string;
  runtime: Runtime & { parseDefinition(input: unknown): unknown };
  generate(body: Record<string, unknown>): Promise<Reply>;
  close(): Promise<void>;
};

// The subset of Vite used here, typed locally because Vite is only installed for apps/web.
type Vite = {
  createServer(config: object): Promise<{
    listen(): Promise<unknown>;
    close(): Promise<void>;
    httpServer: { address(): string | { port: number } | null } | null;
    ssrLoadModule(path: string): Promise<Record<string, unknown>>;
  }>;
};

// Starts the repository's own Vite dev server so requests take the production code path:
// the same prompt, provider settings, decoding and runtime the browser uses.
export async function start(repo: string): Promise<Endpoint> {
  const web = resolve(repo, "apps/web");
  const require = createRequire(join(web, "package.json"));
  const vite: Vite = await import(pathToFileURL(require.resolve("vite")).href);
  // Only the headless evaluation harness loads the local generation middleware.
  const { generator } = await import(pathToFileURL(join(web, "generator.ts")).href);
  const server = await vite.createServer({
    appType: "custom",
    plugins: [generator()],
    root: web,
    configFile: false,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false, watch: null },
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") throw Error("Vite did not start");
  const origin = `http://127.0.0.1:${address.port}`;
  const runtimeDir = resolve(repo, "packages/runtime/src");
  const index = await server.ssrLoadModule(join(runtimeDir, "index.ts"));
  const definition = await server.ssrLoadModule(join(runtimeDir, "definition.ts"));
  return {
    origin,
    runtime: {
      ...(index as unknown as Runtime),
      parseDefinition: (definition.parseGeneratedDefinition ?? definition.parseDefinition) as (
        input: unknown,
      ) => unknown,
    },
    async generate(body) {
      const started = performance.now();
      const response = await fetch(origin + "/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(600000),
      });
      const text = await response.text();
      const wallMs = Math.round(performance.now() - started);
      let parsed: Reply["body"] = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { error: text.slice(0, 500) };
      }
      const header = response.headers.get("x-forma-usage");
      if (header) {
        const { model, input, output } = JSON.parse(header);
        parsed = { ...parsed, model, input, output };
      }
      return { status: response.status, body: parsed, wallMs };
    },
    close: () => server.close(),
  };
}
