import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AsyncEntry } from "@napi-rs/keyring";
import { z } from "zod";

export const corosGrant = z.object({
  issuer: z.string(),
  resource: z.string(),
  tokenEndpoint: z.string(),
  revocationEndpoint: z.string().optional(),
  client: z.string(),
  redirect: z.string(),
  access: z.string(),
  refresh: z.string().optional(),
  expires: z.number(),
});
export type CorosGrant = z.infer<typeof corosGrant>;

const aad = Buffer.from("forma-coros-v1");

// Tokens are encrypted at rest with a key kept in the OS keychain, so copying ~/.forma alone leaks nothing.
export function corosStore(directory: string) {
  const path = join(directory, "coros.enc");
  const entry = () =>
    new AsyncEntry("Forma", "coros:" + createHash("sha256").update(path).digest("hex"));

  async function save(grant: CorosGrant) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const credential = entry();
    let secret = await credential.getPassword();
    if (!secret) {
      secret = randomBytes(32).toString("base64");
      await credential.setPassword(secret);
    }
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(secret, "base64"), nonce);
    cipher.setAAD(aad);
    const data = Buffer.concat([cipher.update(JSON.stringify(grant)), cipher.final()]);
    const temp = path + "." + randomUUID();
    try {
      await writeFile(temp, Buffer.concat([nonce, cipher.getAuthTag(), data]), {
        mode: 0o600,
        flag: "wx",
      });
      await rename(temp, path);
    } finally {
      await rm(temp, { force: true });
    }
  }

  async function load(): Promise<CorosGrant | undefined> {
    let bytes: Buffer;
    try {
      bytes = await readFile(path);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
    const secret = await entry().getPassword();
    if (!secret) return;
    try {
      const decipher = createDecipheriv(
        "aes-256-gcm",
        Buffer.from(secret, "base64"),
        bytes.subarray(0, 12),
      );
      decipher.setAAD(aad);
      decipher.setAuthTag(bytes.subarray(12, 28));
      const text = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
      return corosGrant.parse(JSON.parse(text.toString("utf8")));
    } catch {
      return;
    }
  }

  async function clear() {
    await rm(path, { force: true });
    await entry().deleteCredential();
  }

  return { save, load, clear };
}
