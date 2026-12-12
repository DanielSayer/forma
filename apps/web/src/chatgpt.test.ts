import { test, expect, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { chatSession } from "../server/chatgpt";

test("sign-in verifies the callback, limits inference to the selected account and never persists the bearer token", async () => {
  const dir = await mkdtemp(join(tmpdir(), "forma-test-"));
  const session = chatSession(dir);
  const local = globalThis.fetch;
  try {
    const login = await session.start();
    const params = new URL(login.url).searchParams;
    const callback = new URL(params.get("redirect_uri")!);
    callback.searchParams.set("code", "fixture");
    callback.searchParams.set("client_id", "issued");
    expect((await local(callback)).status).toBe(400);
    expect(() => session.access(login.session, "available")).toThrow();
    const pair = await generateKeyPair("RS256");
    const signed = await new SignJWT({ nonce: params.get("nonce") })
      .setProtectedHeader({ alg: "RS256", kid: "fixture" })
      .setSubject("user")
      .setAudience("issued")
      .setIssuer("https://auth.openai.com")
      .setExpirationTime("1h")
      .sign(pair.privateKey);
    vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
      if (String(url).endsWith("/jwks.json"))
        return Response.json({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "fixture" }] });
      if (String(url).endsWith("/oauth/token")) {
        const body = init.body as URLSearchParams;
        expect(createHash("sha256").update(body.get("code_verifier")!).digest("base64url")).toBe(
          params.get("code_challenge"),
        );
        return Response.json({
          access_token: "fixture-secret",
          scope: "chatgpt.tokens.use.direct",
          id_token: signed,
          expires_in: 3600,
        });
      }
      if (String(url).endsWith("/models"))
        return Response.json({
          models: [
            { slug: "available", display_name: "Model", visibility: "list" },
            { slug: "hidden", display_name: "Private", visibility: "hidden" },
          ],
        });
      throw Error("Unexpected upstream");
    });
    callback.searchParams.set("state", params.get("state")!);
    await local(callback);
    const info = session.status(login.session);
    expect(info.models).toEqual([{ id: "available", name: "Model" }]);
    expect(JSON.stringify(info)).not.toContain("fixture-secret");
    expect(await readFile(join(dir, "registration.json"), "utf8")).not.toContain("fixture-secret");
    expect(() => session.access("wrong", "available")).toThrow();
    expect(() => session.access(login.session, "hidden")).toThrow();
    expect(session.access(login.session, "available")).toBe("fixture-secret");
    session.signOut(login.session);
    expect(() => session.access(login.session, "available")).toThrow();
    const again = new URL((await session.start()).url);
    expect(again.searchParams.get("client_id")).toBe("issued");
    expect(again.searchParams.get("ext_agent_host_id")).toBe(params.get("ext_agent_host_id"));
  } finally {
    session.disconnect();
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true });
  }
});
