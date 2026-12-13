import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { AsyncEntry } from "@napi-rs/keyring";
import lockfile from "proper-lockfile";
import { z } from "zod";
import { ProviderError } from "./openai.ts";

const grant = z.object({
  client: z.string(),
  subject: z.string(),
  account: z.string(),
  access: z.string(),
  expires: z.number(),
  refresh: z.string().optional(),
  choices: z.array(z.object({ id: z.string(), name: z.string() })),
});
type Grant = z.infer<typeof grant>;
const tokenEndpoint = "https://auth.openai.com/api/accounts/oauth/token";
const terminal = new Set([
  "invalid_grant",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function renew(saved: Grant): Promise<Grant | undefined> {
  if (!saved.refresh) return;
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    signal: AbortSignal.timeout(20000),
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: saved.client,
      refresh_token: saved.refresh,
      resource: "https://api.openai.com/v1",
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    if (terminal.has(data.error?.code ?? data.error)) return;
    throw new ProviderError("ChatGPT refresh unavailable. Try again shortly.");
  }
  const token = z
    .object({
      access_token: z.string().min(1),
      expires_in: z.number().positive(),
      refresh_token: z.string().min(1).optional(),
      scope: z.string().optional(),
    })
    .parse(data);
  if (token.scope !== undefined && !token.scope.split(" ").includes("chatgpt.tokens.use.direct"))
    return;
  return {
    ...saved,
    access: token.access_token,
    refresh: token.refresh_token ?? saved.refresh,
    expires: Date.now() + token.expires_in * 1000,
  };
}

async function revoke(saved: Grant) {
  if (!saved.refresh) return true;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt) await delay(400);
    try {
      const response = await fetch("https://auth.openai.com/api/accounts/oauth/revoke", {
        method: "POST",
        signal: AbortSignal.timeout(5000),
        body: new URLSearchParams({
          token: saved.refresh,
          token_type_hint: "refresh_token",
          client_id: saved.client,
        }),
      });
      if (response.status === 200) return true;
      if (response.status < 500) return false;
    } catch {
      continue;
    }
  }
  return false;
}

export function sessionStore(directory: string) {
  const path = join(directory, "session.enc");
  const entry = () => new AsyncEntry("Forma", digest(path));
  async function locked<T>(task: () => Promise<T>) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const release = await lockfile.lock(directory, {
      stale: 30000,
      retries: { retries: 60, minTimeout: 50, maxTimeout: 500 },
    });
    try {
      return await task();
    } finally {
      await release();
    }
  }
  async function write(id: string, saved: Grant) {
    const credential = entry();
    let secret = await credential.getPassword();
    if (!secret) {
      secret = randomBytes(32).toString("base64");
      await credential.setPassword(secret);
    }
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(secret, "base64"), nonce);
    cipher.setAAD(Buffer.from(id));
    const data = Buffer.concat([cipher.update(JSON.stringify(saved)), cipher.final()]);
    const temp = path + "." + randomUUID();
    try {
      await writeFile(
        temp,
        Buffer.concat([Buffer.from(digest(id), "hex"), nonce, cipher.getAuthTag(), data]),
        { mode: 0o600, flag: "wx" },
      );
      await rename(temp, path);
    } finally {
      await rm(temp, { force: true });
    }
  }
  async function read(id: string) {
    if (typeof id !== "string" || !id) return;
    let bytes: Buffer;
    try {
      bytes = await readFile(path);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
    if (bytes.subarray(0, 32).toString("hex") !== digest(id)) return;
    const secret = await entry().getPassword();
    if (!secret) return;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      Buffer.from(secret, "base64"),
      bytes.subarray(32, 44),
    );
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(bytes.subarray(44, 60));
    return grant.parse(
      JSON.parse(Buffer.concat([decipher.update(bytes.subarray(60)), decipher.final()]).toString()),
    );
  }
  async function clear() {
    await rm(path, { force: true });
    await entry().deleteCredential();
  }
  return {
    save: (id: string, saved: Grant) => locked(() => write(id, saved)),
    load: (id: string) =>
      locked(async () => {
        const saved = await read(id);
        if (!saved || saved.expires > Date.now() + 60000) return saved;
        const next = await renew(saved);
        if (!next) {
          await clear();
          return;
        }
        await write(id, next);
        return next;
      }),
    signOut: (id: string) =>
      locked(async () => {
        const saved = await read(id);
        if (!saved) return {};
        const confirmed = await revoke(saved);
        await clear();
        return confirmed
          ? {}
          : {
              error:
                "Signed out locally. Revocation was not confirmed. Disconnect Forma in ChatGPT settings.",
            };
      }),
  };
}
