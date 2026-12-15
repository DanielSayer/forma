import { afterEach, expect, test } from "vitest";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createServer, type ViteDevServer } from "vite";

const root = join(import.meta.dirname, "..");
let server: ViteDevServer | undefined;

afterEach(() => server?.close());

async function start(mode: string) {
  server = await createServer({
    root,
    configFile: join(root, "vite.config.ts"),
    mode,
    logLevel: "silent",
    server: { port: 0, strictPort: false },
  });
  await server.listen();
  return "http://localhost:" + (server.httpServer!.address() as AddressInfo).port;
}

// An empty prompt reaches the generator and fails validation, so 400 means the origin passed.
function generate(base: string, origin: string) {
  return fetch(base + "/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ prompt: "" }),
  });
}

test.each(["development", "bridge"])(
  "%s mode only accepts the server's own pages",
  async (mode) => {
    const base = await start(mode);
    expect((await generate(base, "http://localhost")).status).toBe(403);
    expect((await generate(base, "http://localhost:1")).status).toBe(403);
    expect((await generate(base, "http://evil.example")).status).toBe(403);
    expect((await generate(base, base)).status).toBe(400);
  },
);
