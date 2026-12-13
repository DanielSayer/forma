import { test, expect, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sessionStore } from "../server/session-store";

const grant = {
  client: "issued",
  subject: "subject",
  account: "test",
  access: "old",
  refresh: "refresh",
  expires: 0,
  choices: [],
};

test("an outage keeps the stored grant, but terminal refresh failures clear it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "forma-outage-"));
  const store = sessionStore(dir);
  try {
    await store.save("owner", grant);
    vi.stubGlobal("fetch", async () => Response.json({ error: "server_error" }, { status: 503 }));
    await expect(store.load("owner")).rejects.toThrow("unavailable");
    vi.stubGlobal("fetch", async () => Response.json({ error: "invalid_grant" }, { status: 400 }));
    await expect(sessionStore(dir).load("owner")).resolves.toBeUndefined();
    vi.stubGlobal("fetch", async () => {
      throw Error("Stale grant retried");
    });
    await expect(sessionStore(dir).load("owner")).resolves.toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true });
  }
});

test("disconnect clears the session and warns if revocation cannot be confirmed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "forma-revoke-"));
  try {
    const store = sessionStore(dir);
    await store.save("owner", grant);
    vi.stubGlobal("fetch", async () => new Response(null, { status: 403 }));
    expect(await store.signOut("owner")).toMatchObject({
      error: expect.stringContaining("not confirmed"),
    });
    expect(await store.load("owner")).toBeUndefined();
  } finally {
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true });
  }
});
