import { request as send, createServer, type IncomingMessage } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { Connect, ViteDevServer } from "vite";
import { generator } from "../generator";
import { decideOpenAI } from "../server/openai";
import { directions } from "../server/decision";
import { apiModel } from "../server/apiModel";
import { decideOnDevice, type FormaAI } from "./nativeAI";

const clarify = { tool: "clarify", message: "Which game do you mean?" };
const valid = JSON.stringify({ decision: clarify });
const invalidRaw = JSON.stringify({ decision: { tool: "edit", instruction: "Win by ten" } });

const turn = {
  request: "Who is winning?",
  recent: [{ role: "user", text: "Give Sarah five points" }],
  apps: [{ name: "Scores", values: { Sarah: 6, Josh: 2 } }],
};

function completed(text: string) {
  const event = {
    type: "response.completed",
    response: {
      model: "fixture-model",
      usage: { input_tokens: 40, output_tokens: 8 },
      output: [{ type: "message", content: [{ type: "output_text", text }] }],
    },
  };
  return new Response("data: " + JSON.stringify(event) + "\n\n", {
    headers: { "Content-Type": "text/event-stream" },
  });
}

function tablet(generate: FormaAI["generate"]): FormaAI {
  const unused = () => Promise.reject(Error("unused"));
  return {
    status: unused,
    connectChatGPT: unused,
    disconnectChatGPT: unused,
    enterApiKey: unused,
    removeApiKey: unused,
    generate,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("a decision request sends the turn unstored with the decision schema and returns only the decision", async () => {
  let sent: Record<string, any> = {};
  const decision = await decideOpenAI("fixture", "test-model", turn, async (_, init) => {
    sent = JSON.parse(String(init?.body));
    return completed(valid);
  });
  expect(decision).toEqual(clarify);
  expect(sent).toMatchObject({
    model: "test-model",
    store: false,
    stream: true,
    instructions: directions,
    text: { format: { type: "json_schema", strict: true, name: "forma_decision" } },
  });
  expect(JSON.parse(sent.input[0].content)).toEqual(turn);
});

test("an invalid or truncated decision is rejected rather than returned", async () => {
  await expect(
    decideOpenAI("fixture", "m", turn, async () => completed(invalidRaw)),
  ).rejects.toThrow("invalid reply");
  await expect(
    decideOpenAI(
      "fixture",
      "m",
      turn,
      async () =>
        new Response('data: {"type":"response.output_text.delta","delta":"{"}\n\n', {
          headers: { "Content-Type": "text/event-stream" },
        }),
    ),
  ).rejects.toThrow("ended");
});

test("the tablet sends the same decision request as the development server", async () => {
  let server: Record<string, unknown> = {};
  await decideOpenAI("fixture", apiModel, turn, async (_, init) => {
    server = JSON.parse(String(init?.body));
    return completed(valid);
  });
  const calls: Parameters<FormaAI["generate"]>[0][] = [];
  const decision = await decideOnDevice(
    tablet(async (options) => {
      calls.push(options);
      return { raw: valid, model: "fixture-model" };
    }),
    { provider: "chatgpt", model: apiModel, input: turn },
  );
  const { model, store, stream, ...shared } = server;
  expect({ model, store, stream }).toEqual({ model: apiModel, store: false, stream: true });
  expect(JSON.parse(calls[0].payload)).toEqual(shared);
  expect(calls[0]).toMatchObject({ provider: "chatgpt", model: apiModel });
  expect(decision).toEqual(clarify);

  const invalid = tablet(async () => ({ raw: invalidRaw, model: "m" }));
  await expect(
    decideOnDevice(invalid, { provider: "openai", model: apiModel, input: turn }),
  ).rejects.toThrow("invalid reply");
  const limited = tablet(() => Promise.reject(Error("OpenAI usage or rate limit reached.")));
  await expect(
    decideOnDevice(limited, { provider: "openai", model: apiModel, input: turn }),
  ).rejects.toThrow("OpenAI usage or rate limit reached.");
});

/** Runs the real development middleware on a loopback port, with OpenAI replaced by `openai`. */
async function devServer(openai: typeof fetch) {
  vi.stubEnv("OPENAI_API_KEY", "sk-fixture");
  vi.stubEnv("FORMA_OPENAI_MODEL", "fixture-api-model");
  vi.stubGlobal("fetch", openai);
  let handler: Connect.NextHandleFunction = () => {};
  const plugin = generator() as { configureServer: (server: ViteDevServer) => void };
  plugin.configureServer({
    config: { mode: "test", envDir: await mkdtemp(join(tmpdir(), "forma-env-")) },
    middlewares: { use: (_: string, h: Connect.NextHandleFunction) => (handler = h) },
  } as unknown as ViteDevServer);
  const http = createServer((req, res) => {
    req.url = req.url!.replace(/^\/api/, "");
    handler(req as Connect.IncomingMessage, res, () => {});
  });
  await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
  const port = (http.address() as { port: number }).port;
  const post = (path: string, body: unknown) =>
    new Promise<{ status: number; body: unknown; usage?: unknown }>((resolve, reject) => {
      const host = "127.0.0.1:" + port;
      const req = send(
        `http://${host}/api/${path}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: "http://" + host },
        },
        async (res: IncomingMessage) => {
          let text = "";
          for await (const chunk of res) text += chunk;
          const header = res.headers["x-forma-usage"];
          resolve({
            status: res.statusCode!,
            body: JSON.parse(text),
            usage: typeof header === "string" ? JSON.parse(header) : undefined,
          });
        },
      );
      req.on("error", reject).end(JSON.stringify(body));
    });
  return { post, close: () => http.close() };
}

test("the browser's /api/decide returns the decision itself using the configured API model", async () => {
  let sent: Record<string, any> = {};
  const server = await devServer(async (_, init) => {
    sent = JSON.parse(String(init?.body));
    return completed(valid);
  });
  try {
    const ok = await server.post("decide", { input: turn, provider: "openai" });
    expect(ok).toEqual({
      status: 200,
      body: clarify,
      usage: { model: "fixture-model", input: 40, output: 8 },
    });
    expect(sent.model).toBe("fixture-api-model");
    expect(JSON.parse(sent.input[0].content)).toEqual(turn);

    expect((await server.post("decide", { provider: "openai" })).status).toBe(400);
    expect(await server.post("decide", { input: turn })).toMatchObject({
      status: 400,
      body: { error: expect.stringContaining("Choose OpenAI API or ChatGPT plan") },
    });
  } finally {
    server.close();
  }
});

test("the browser's /api/decide reports a provider error instead of an invalid decision", async () => {
  const server = await devServer(async () => completed(invalidRaw));
  try {
    expect(await server.post("decide", { input: turn, provider: "openai" })).toEqual({
      status: 502,
      usage: { model: "fixture-model", input: 40, output: 8 },
      body: { error: "OpenAI returned an invalid reply. Try again." },
    });
  } finally {
    server.close();
  }
});
