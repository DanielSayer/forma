import { sessionStore } from "./session-store.ts";
import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { ProviderError } from "./openai.ts";

const issuer = "https://auth.openai.com";
const resource = "https://api.openai.com/v1";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"));
const random = () => randomBytes(32).toString("base64url");
const identity = z.object({
  host: z.string(),
  client: z.string().optional(),
  subject: z.string().optional(),
});
type Registration = z.infer<typeof identity>;

async function save(directory: string, reg: Registration) {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, "registration.json"), JSON.stringify(reg), { mode: 0o600 });
}
async function registration(directory: string): Promise<Registration> {
  try {
    return identity.parse(JSON.parse(await readFile(join(directory, "registration.json"), "utf8")));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    const reg = { host: "urn:uuid:" + randomUUID() };
    await save(directory, reg);
    return reg;
  }
}
const models = z.object({
  models: z.array(z.object({ slug: z.string(), display_name: z.string(), visibility: z.string() })),
});
async function exchange(
  reg: Registration,
  client: string,
  code: string,
  verifier: string,
  redirect: string,
  nonce: string,
) {
  const response = await fetch(issuer + "/api/accounts/oauth/token", {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: client,
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
      resource,
    }),
  });
  if (!response.ok) throw Error();
  const token = z
    .object({
      id_token: z.string(),
      access_token: z.string(),
      refresh_token: z.string().optional(),
      scope: z.string(),
      expires_in: z.number(),
    })
    .parse(await response.json());
  const { payload } = await jwtVerify(token.id_token, keys, {
    issuer,
    audience: client,
    requiredClaims: ["sub", "nonce", "exp"],
  });
  if (payload.nonce !== nonce || !payload.sub || (reg.subject && reg.subject !== payload.sub))
    throw Error();

  if (!token.scope.split(" ").includes("chatgpt.tokens.use.direct"))
    throw new ProviderError("ChatGPT plan access was not granted.");
  const catalog = await fetch(resource + "/models", {
    headers: { Authorization: "Bearer " + token.access_token },
    signal: AbortSignal.timeout(20000),
  });
  if (!catalog.ok) throw new ProviderError("Could not load models from your ChatGPT plan.");
  const choices = models
    .parse(await catalog.json())
    .models.filter((m) => m.visibility === "list")
    .map((m) => ({ id: m.slug, name: m.display_name }));
  if (!choices.length) throw new ProviderError("No models are available on this plan.");
  return {
    subject: payload.sub,
    client,
    refresh: token.refresh_token,
    access: token.access_token,
    expires: Date.now() + token.expires_in * 1000,
    account: typeof payload.email === "string" ? payload.email : "Connected",
    choices,
  };
}

export function chatSession(directory = join(homedir(), ".forma")) {
  const store = sessionStore(directory);
  let owner = "";
  let failure = "";
  let pending = false;
  let cancel = () => {};
  function disconnect() {
    cancel();

    owner = "";
    pending = false;
    failure = "";
  }
  async function start() {
    disconnect();
    const id = random();
    owner = id;
    const reg = await registration(directory);
    if (owner !== id) throw Error();
    const state = random(),
      nonce = random(),
      verifier = random();
    let redirect = "";
    pending = true;
    const server = createServer(async (req, res) => {
      const url = new URL("http://127.0.0.1/" + (req.url ?? "").slice(1));
      const params = url.searchParams;
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      if (
        req.method !== "GET" ||
        url.pathname !== "/auth/callback" ||
        params.get("state") !== state ||
        owner !== id ||
        !pending ||
        !server.listening
      ) {
        res.writeHead(400).end("Invalid sign-in attempt.");
        return;
      }
      cancel();
      try {
        const code = params.get("code"),
          client = params.get("client_id") ?? reg.client;
        if (
          !code ||
          params.has("error") ||
          !client ||
          client === "dynamic_agent_client" ||
          (reg.client && reg.client !== client)
        )
          throw Error();
        const session = await exchange(reg, client, code, verifier, redirect, nonce);
        if (owner !== id) throw Error();
        await save(directory, { host: reg.host, client, subject: session.subject });
        if (owner !== id) throw Error();
        await store.save(id, session);
        res.end("ChatGPT connected. Close this tab and return to Forma.");
      } catch (e) {
        if (owner === id)
          failure =
            e instanceof ProviderError
              ? e.message
              : "ChatGPT sign-in failed or was cancelled. Check plan eligibility and try again.";
        res.end("Sign-in could not finish. Return to Forma.");
      } finally {
        if (owner === id) pending = false;
      }
    });
    await new Promise<void>((resolve, reject) =>
      server.once("error", reject).listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string" || owner !== id) {
      server.close();
      throw Error();
    }
    const timer = setTimeout(() => {
      server.close();
      pending = false;
      failure = "Sign-in timed out.";
    }, 300000);
    cancel = () => {
      clearTimeout(timer);
      server.close();
    };
    redirect = "http://127.0.0.1:" + address.port + "/auth/callback";
    const query = new URLSearchParams({
      client_id: reg.client ?? "dynamic_agent_client",
      ext_agent_host_id: reg.host,
      response_type: "code",
      redirect_uri: redirect,
      scope: "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
      resource,
      state,
      nonce,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    if (!reg.client) query.set("agent_name_hint", "Forma");
    return { session: id, url: issuer + "/api/accounts/authorize?" + query };
  }
  async function status(id: string) {
    if (owner === id && (pending || failure)) return { pending, error: failure };
    try {
      const saved = await store.load(id);
      if (!saved) return { error: "Reconnect ChatGPT to continue." };
      return { account: saved.account, models: saved.choices };
    } catch {
      return {
        error:
          "Could not restore ChatGPT. Check your connection and system keyring, then try again.",
        retry: true,
      };
    }
  }
  async function access(id: string, model: string) {
    const saved = await store.load(id);
    if (!saved) throw new ProviderError("Reconnect ChatGPT to continue.");
    if (!saved.choices.some((m) => m.id === model))
      throw new ProviderError("Choose an available ChatGPT model.");
    return saved.access;
  }
  return {
    start,
    status,
    access,
    disconnect,
    async signOut(id: string) {
      if (owner === id) disconnect();
      return store.signOut(id);
    },
  };
}
