import { test, expect } from "@playwright/test";

test("local generation rejects cross-origin requests before inference", async ({ request }) => {
  const response = await request.post("/api/generate", {
    headers: { Origin: "https://example.org" },
    data: { prompt: "Generate" },
  });
  expect(response.status()).toBe(403);
});
test("empty prompts never reach the model", async ({ request, baseURL }) => {
  const response = await request.post("/api/generate", {
    headers: { Origin: baseURL! },
    data: { prompt: "  " },
  });
  expect(response.status()).toBe(400);
});
