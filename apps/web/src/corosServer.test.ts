import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { corosSession } from "../server/coros";

const local = globalThis.fetch;
const cleanup: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const task of cleanup.splice(0)) await task();
});

async function serve(directory: string) {
  const session = corosSession(directory, "https://mcp.example/mcp");
  const server: Server = createServer((req, res) => {
    req.url = req.url!.replace(/^\/api\/coros/, "");
    void session.handle(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => new Promise((resolve) => server.close(resolve)));
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const call = (path: string, body: unknown = {}, from = origin) =>
    local(origin + "/api/coros/" + path, {
      method: "POST",
      headers: { "content-type": "application/json", origin: from },
      body: JSON.stringify(body),
    });
  return { origin, call };
}

function fakeCoros() {
  const state = {
    challenge: "",
    access: "access-1",
    refresh: "refresh-1",
    expiresIn: 2592000,
    revoked: "",
    toolArgs: undefined as unknown,
  };
  const remote = async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    if (url.startsWith("http://127.0.0.1")) return local(input, init);
    if (url === "https://mcp.example/.well-known/oauth-protected-resource/mcp")
      return Response.json({
        resource: "https://region.example/mcp",
        authorization_servers: ["https://region.example"],
      });
    if (url === "https://region.example/.well-known/oauth-authorization-server")
      return Response.json({
        issuer: "https://region.example",
        authorization_endpoint: "https://region.example/oauth2/authorize",
        token_endpoint: "https://region.example/oauth2/token",
        registration_endpoint: "https://region.example/connect/register",
        revocation_endpoint: "https://region.example/oauth2/revoke",
        code_challenge_methods_supported: ["S256"],
      });
    if (url.endsWith("/connect/register")) return Response.json({ client_id: "client-1" });
    if (url.endsWith("/oauth2/token")) {
      const body = init.body as URLSearchParams;
      const verified =
        body.get("grant_type") === "authorization_code"
          ? createHash("sha256").update(body.get("code_verifier")!).digest("base64url") ===
            state.challenge
          : body.get("refresh_token") === state.refresh;
      if (!verified) return Response.json({ error: "invalid_grant" }, { status: 400 });
      if (body.get("grant_type") === "refresh_token") {
        state.access = "access-2";
        state.refresh = "refresh-2";
      }
      return Response.json({
        access_token: state.access,
        refresh_token: state.refresh,
        expires_in: state.expiresIn,
      });
    }
    if (url.endsWith("/oauth2/revoke")) {
      state.revoked = (init.body as URLSearchParams).get("token")!;
      return new Response("");
    }
    if (url === "https://region.example/mcp") {
      const auth = new Headers(init.headers).get("authorization");
      if (auth !== "Bearer " + state.access) return new Response("", { status: 401 });
      if (init.method === "DELETE") return new Response("");
      const message = JSON.parse(init.body as string);
      if (message.method === "initialize")
        return Response.json(
          { jsonrpc: "2.0", id: message.id, result: { protocolVersion: "2025-06-18" } },
          { headers: { "mcp-session-id": "s1" } },
        );
      if (message.method === "tools/call") {
        state.toolArgs = message.params;
        const text =
          "Sport Records — 2026-12-07 to 2026-12-18 (2 records)\n\n" +
          "1. Run(100) — 2026-12-09\n   Duration: 0:30:00 | Distance: 6.4 km\n\n" +
          "2. Run(100) — 2026-12-15\n   Duration: 1:00:00 | Distance: 12.5 km";
        const event = {
          jsonrpc: "2.0",
          id: message.id,
          result: { content: [{ type: "text", text }] },
        };
        return new Response(`event: message\ndata: ${JSON.stringify(event)}\n\n`, {
          headers: { "content-type": "text/event-stream" },
        });
      }
      return new Response("", { status: 202 });
    }
    throw new Error("Unexpected request " + url);
  };
  vi.stubGlobal("fetch", remote);
  return state;
}

test("connecting stores an encrypted grant that survives a restart, refreshes and disconnects", async () => {
  const dir = await mkdtemp(join(tmpdir(), "forma-coros-"));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  const coros = fakeCoros();
  const first = await serve(dir);

  expect((await first.call("status", {}, "https://evil.example")).status).toBe(403);
  expect(await (await first.call("status")).json()).toEqual({ connected: false });
  expect((await first.call("runs", { start: "2026-12-07", end: "2026-12-18" })).status).toBe(401);

  const { url } = await (await first.call("connect", { returnTo: "/home?tab=1" })).json();
  const authorize = new URL(url);
  expect(authorize.origin + authorize.pathname).toBe("https://region.example/oauth2/authorize");
  expect(authorize.searchParams.get("resource")).toBe("https://region.example/mcp");
  coros.challenge = authorize.searchParams.get("code_challenge")!;
  const callback = new URL(authorize.searchParams.get("redirect_uri")!);
  expect(callback.origin).toBe(first.origin);

  callback.searchParams.set("code", "code-1");
  callback.searchParams.set("state", "forged");
  const forged = await local(callback, { redirect: "manual" });
  expect(forged.headers.get("location")).toBe("/?coros=error");
  expect(await (await first.call("status")).json()).toEqual({ connected: false });

  callback.searchParams.set("state", authorize.searchParams.get("state")!);
  const accepted = await local(callback, { redirect: "manual" });
  expect(accepted.headers.get("location")).toBe("/home?tab=1&coros=connected");
  expect((await local(callback, { redirect: "manual" })).headers.get("location")).toBe(
    "/?coros=error",
  );
  expect((await readFile(join(dir, "coros.enc"))).includes("access-1")).toBe(false);

  const restarted = await serve(dir);
  expect(await (await restarted.call("status")).json()).toEqual({ connected: true });
  coros.access = "rotated-by-server";
  const runs = await restarted.call("runs", { start: "2026-12-07", end: "2026-12-18" });
  expect(await runs.json()).toEqual({
    runs: [
      { date: "2026-12-09", km: 6.4 },
      { date: "2026-12-15", km: 12.5 },
    ],
  });
  expect(coros.toolArgs).toMatchObject({
    name: "querySportRecords",
    arguments: { startDate: "20261207", endDate: "20261218" },
  });

  expect(await (await restarted.call("disconnect")).json()).toEqual({ revoked: true });
  expect(coros.revoked).toBe("refresh-2");
  expect(await (await restarted.call("status")).json()).toEqual({ connected: false });
});

test("COROS failures surface as errors instead of empty totals", async () => {
  const dir = await mkdtemp(join(tmpdir(), "forma-coros-"));
  cleanup.push(() => rm(dir, { recursive: true, force: true }));
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) =>
    String(input).startsWith("http://127.0.0.1")
      ? local(input, init)
      : new Response("", { status: 503 }),
  );
  const server = await serve(dir);
  const response = await server.call("connect");
  expect(response.status).toBe(502);
  expect((await response.json()).error).toMatch(/COROS/);
  expect((await server.call("runs", { start: "18-12-2026", end: "x" })).status).toBe(400);
});
