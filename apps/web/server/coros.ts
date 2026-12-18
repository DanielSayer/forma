import { createHash, randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";
import { CorosAuthError, CorosUnavailable, queryRuns } from "./corosMcp.ts";
import { corosStore, type CorosGrant } from "./corosStore.ts";
import { allowedRequest } from "./origin.ts";

// The global host routes accounts to a regional server. Set FORMA_COROS_MCP_URL to
// https://mcpeu.coros.com/mcp or https://mcpcn.coros.com/mcp when the global route fails.
export const defaultCorosEndpoint = "https://mcp.coros.com/mcp";
const scope = "mcp.tools offline_access";
const pendingTtl = 10 * 60 * 1000;
const loopback = ["localhost", "127.0.0.1", "[::1]"];

const protectedResource = z.object({
  resource: z.string().url(),
  authorization_servers: z.array(z.string().url()).min(1),
});
const serverMetadata = z.object({
  issuer: z.string().url(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  registration_endpoint: z.string().url(),
  revocation_endpoint: z.string().url().optional(),
  code_challenge_methods_supported: z.array(z.string()).optional(),
});
const tokenResponse = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive().optional(),
  refresh_token: z.string().min(1).optional(),
});
const dateRange = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

type Pending = {
  verifier: string;
  redirect: string;
  client: string;
  returnTo: string;
  created: number;
  resource: string;
  metadata: z.infer<typeof serverMetadata>;
};

async function json(url: string, init?: RequestInit) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), ...init });
  const body = await response.json().catch(() => ({}));
  return { ok: response.ok, body };
}

async function discover(endpoint: string) {
  const url = new URL(endpoint);
  const prm = await json(`${url.origin}/.well-known/oauth-protected-resource${url.pathname}`);
  if (!prm.ok) throw new CorosUnavailable("COROS authorization discovery failed");
  const resource = protectedResource.parse(prm.body);
  const issuer = new URL(resource.authorization_servers[0]);
  const meta = await json(`${issuer.origin}/.well-known/oauth-authorization-server`);
  if (!meta.ok) throw new CorosUnavailable("COROS authorization discovery failed");
  const metadata = serverMetadata.parse(meta.body);
  if (!metadata.code_challenge_methods_supported?.includes("S256"))
    throw new CorosUnavailable("COROS authorization does not support PKCE");
  return { resource: resource.resource, metadata };
}

function safeReturn(value: unknown) {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : "/";
}

function withStatus(path: string, status: string) {
  const url = new URL(path, "http://local");
  url.searchParams.set("coros", status);
  return url.pathname + url.search + url.hash;
}

export function corosSession(
  directory = join(homedir(), ".forma"),
  endpoint = defaultCorosEndpoint,
) {
  const store = corosStore(directory);
  const pending = new Map<string, Pending>();
  let registration: { redirect: string; client: string; issuer: string } | undefined;
  let queue = Promise.resolve();

  // Refresh tokens rotate, so concurrent refreshes must not race and discard the newer token.
  function serial<T>(task: () => Promise<T>) {
    const run = queue.then(task);
    queue = run.then(
      () => {},
      () => {},
    );
    return run;
  }

  async function start(origin: string, returnTo: unknown) {
    const { resource, metadata } = await discover(endpoint);
    const redirect = origin + "/api/coros/callback";
    if (registration?.redirect !== redirect || registration.issuer !== metadata.issuer) {
      const registered = await json(metadata.registration_endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "Forma",
          redirect_uris: [redirect],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
          scope,
        }),
      });
      if (!registered.ok) throw new CorosUnavailable("COROS client registration failed");
      const client = z.object({ client_id: z.string().min(1) }).parse(registered.body).client_id;
      registration = { redirect, client, issuer: metadata.issuer };
    }
    const now = Date.now();
    for (const [key, value] of pending) if (now - value.created > pendingTtl) pending.delete(key);
    const state = randomBytes(24).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    pending.set(state, {
      verifier,
      redirect,
      client: registration.client,
      returnTo: safeReturn(returnTo),
      created: now,
      resource,
      metadata,
    });
    const url = new URL(metadata.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: registration.client,
      redirect_uri: redirect,
      scope,
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      resource,
    }).toString();
    return { url: url.toString() };
  }

  async function exchange(flow: Pending, code: string) {
    const token = await json(flow.metadata.token_endpoint, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: flow.redirect,
        client_id: flow.client,
        code_verifier: flow.verifier,
        resource: flow.resource,
      }),
    });
    if (!token.ok) throw new CorosAuthError();
    const issued = tokenResponse.parse(token.body);
    await serial(() =>
      store.save({
        issuer: flow.metadata.issuer,
        resource: flow.resource,
        tokenEndpoint: flow.metadata.token_endpoint,
        revocationEndpoint: flow.metadata.revocation_endpoint,
        client: flow.client,
        redirect: flow.redirect,
        access: issued.access_token,
        refresh: issued.refresh_token,
        expires: Date.now() + (issued.expires_in ?? 3600) * 1000,
      }),
    );
  }

  async function callback(url: URL) {
    const state = url.searchParams.get("state") ?? "";
    const flow = pending.get(state);
    pending.delete(state);
    if (!flow || Date.now() - flow.created > pendingTtl) return "/?coros=error";
    const code = url.searchParams.get("code");
    if (!code || url.searchParams.get("error")) return withStatus(flow.returnTo, "denied");
    try {
      await exchange(flow, code);
      return withStatus(flow.returnTo, "connected");
    } catch {
      return withStatus(flow.returnTo, "error");
    }
  }

  async function renew(saved: CorosGrant): Promise<CorosGrant | undefined> {
    if (!saved.refresh) return;
    const token = await json(saved.tokenEndpoint, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: saved.refresh,
        client_id: saved.client,
        resource: saved.resource,
      }),
    });
    if (!token.ok) {
      if (token.body?.error === "invalid_grant") return;
      throw new CorosUnavailable("COROS token refresh unavailable");
    }
    const issued = tokenResponse.parse(token.body);
    return {
      ...saved,
      access: issued.access_token,
      refresh: issued.refresh_token ?? saved.refresh,
      expires: Date.now() + (issued.expires_in ?? 3600) * 1000,
    };
  }

  function grant(force = false) {
    return serial(async () => {
      const saved = await store.load();
      if (!saved || (!force && saved.expires > Date.now() + 60000)) return saved;
      const next = await renew(saved);
      if (!next) await store.clear();
      else await store.save(next);
      return next;
    });
  }

  async function runs(start: string, end: string) {
    let saved = await grant();
    if (!saved) throw new CorosAuthError();
    try {
      return await queryRuns(saved.resource, saved.access, start, end);
    } catch (e) {
      if (!(e instanceof CorosAuthError)) throw e;
      saved = await grant(true);
      if (!saved) throw e;
      return queryRuns(saved.resource, saved.access, start, end);
    }
  }

  async function disconnect() {
    return serial(async () => {
      const saved = await store.load();
      if (!saved) return { revoked: true };
      let revoked = !saved.revocationEndpoint;
      if (saved.revocationEndpoint) {
        const token = saved.refresh ?? saved.access;
        revoked = await fetch(saved.revocationEndpoint, {
          method: "POST",
          signal: AbortSignal.timeout(5000),
          body: new URLSearchParams({
            token,
            token_type_hint: saved.refresh ? "refresh_token" : "access_token",
            client_id: saved.client,
          }),
        }).then(
          (r) => r.ok,
          () => false,
        );
      }
      await store.clear();
      return { revoked };
    });
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("Cache-Control", "no-store");
    const path = (req.url ?? "").split("?")[0];
    if (req.method === "GET" && path === "/callback") {
      const host = req.headers.host ?? "";
      if (!loopback.some((name) => host === name + ":" + req.socket.localPort)) {
        res.writeHead(403).end();
        return;
      }
      const target = await callback(new URL(req.url!, "http://" + host));
      res.writeHead(302, { Location: target }).end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    if (!allowedRequest(req)) {
      res.writeHead(403).end("{}");
      return;
    }
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 10000) {
        res.writeHead(413).end("{}");
        return;
      }
    }
    try {
      const input = body ? JSON.parse(body) : {};
      switch (path) {
        case "/connect":
          res.end(JSON.stringify(await start(req.headers.origin!, input.returnTo)));
          return;
        case "/status":
          res.end(JSON.stringify({ connected: !!(await grant()) }));
          return;
        case "/disconnect":
          res.end(JSON.stringify(await disconnect()));
          return;
        case "/runs": {
          const range = dateRange.safeParse(input);
          if (!range.success) {
            res.writeHead(400).end(JSON.stringify({ error: "Invalid date range" }));
            return;
          }
          res.end(JSON.stringify({ runs: await runs(range.data.start, range.data.end) }));
          return;
        }
        default:
          res.writeHead(404).end("{}");
      }
    } catch (e) {
      const status = e instanceof CorosAuthError ? 401 : 502;
      const error =
        status === 401
          ? "COROS is not connected"
          : e instanceof CorosUnavailable
            ? e.message
            : "COROS is unavailable";
      res.writeHead(status).end(JSON.stringify({ error }));
    }
  }

  return { handle };
}

export function coros(): Plugin {
  return {
    name: "forma-coros",
    configureServer(server) {
      const session = corosSession(
        undefined,
        process.env.FORMA_COROS_MCP_URL || defaultCorosEndpoint,
      );
      server.middlewares.use("/api/coros", (req, res) => void session.handle(req, res));
    },
  };
}
