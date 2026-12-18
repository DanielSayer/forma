import { expect, test } from "vitest";
import { resolve } from "node:path";
import { start } from "../../../eval/src/endpoint";
// An empty prompt reaches the generator and fails validation, so 400 means the origin passed.
function generate(base: string, origin: string) {
  return fetch(base + "/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ prompt: "" }),
  });
}

test("the headless evaluation endpoint only accepts its own origin", async () => {
  const endpoint = await start(resolve(import.meta.dirname, "../../.."));
  try {
    const base = endpoint.origin;
    expect((await generate(base, "http://localhost")).status).toBe(403);
    expect((await generate(base, "http://localhost:1")).status).toBe(403);
    expect((await generate(base, "http://evil.example")).status).toBe(403);
    expect((await generate(base, base)).status).toBe(400);
  } finally {
    await endpoint.close();
  }
});
