import { afterEach, expect, test, vi } from "vitest";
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
