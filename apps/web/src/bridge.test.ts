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

test("the device bridge lets the bundled Android app reach the generator", async () => {
  const base = await start("bridge");
  const preflight = await fetch(base + "/api/generate", {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  expect(preflight.headers.get("access-control-allow-origin")).toBe("http://localhost");

  const reply = await generate(base, "http://localhost");
  expect(reply.status).toBe(400);
  expect(reply.headers.get("access-control-allow-origin")).toBe("http://localhost");
  expect((await generate(base, "http://evil.example")).status).toBe(403);
  expect((await generate(base, "http://localhost:1")).status).toBe(403);
});

test("the ordinary development server only accepts its own pages", async () => {
  const base = await start("development");
  expect((await generate(base, "http://localhost")).status).toBe(403);
  expect((await generate(base, base)).status).toBe(400);
});
