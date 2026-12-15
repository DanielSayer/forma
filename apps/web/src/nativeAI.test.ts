import { expect, test } from "vitest";
import { openApp, render, run } from "@forma/runtime";
import { generateOpenAI } from "../server/openai";
import { apiModel } from "../server/apiModel";
import { generateOnDevice, type FormaAI } from "./nativeAI";

const counter = {
  name: "Stitches",
  state: [{ key: "n", value: 0 }],
  collections: [],
  schedules: [],
  view: [{ button: "Add", actions: [{ action: "increment", target: "n", value: 1 }] }],
};

/** Stands in for the Android plugin, which owns the credential and the HTTPS call. */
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

test("the tablet sends the same structured request as the development server and installs a working app", async () => {
  const previous = { name: "Old", state: { n: 3 }, view: [] };
  let server: Record<string, unknown> = {};
  await generateOpenAI("fixture", apiModel, "Count stitches", previous, async (_, init) => {
    server = JSON.parse(String(init?.body));
    return new Response("", { headers: { "Content-Type": "text/event-stream" } });
  }).catch(() => {}); // Only the outgoing request matters here; the empty stream fails.

  const sent: Parameters<FormaAI["generate"]>[0][] = [];
  const result = await generateOnDevice(
    tablet(async (options) => {
      sent.push(options);
      return { raw: JSON.stringify(counter), model: "fixture-model", input: 10, output: 20 };
    }),
    { provider: "openai", model: apiModel, prompt: "Count stitches", definition: previous },
  );

  const { model, store, stream, ...shared } = server;
  expect({ model, store, stream }).toEqual({ model: apiModel, store: false, stream: true });
  expect(JSON.parse(sent[0].payload)).toEqual(shared);
  expect(sent[0]).toMatchObject({ provider: "openai", model: apiModel });

  expect(result).toMatchObject({ model: "fixture-model", output: 20 });
  const app = openApp(result.definition as never, { n: 4 });
  expect(run(app, render(app)[0].actions!).state.n).toBe(5);
});

test("an invalid reply or a native failure never yields a definition", async () => {
  const invalid = tablet(async () => ({ raw: '{"name":"x"}', model: "m" }));
  await expect(
    generateOnDevice(invalid, { provider: "chatgpt", model: "m", prompt: "x" }),
  ).rejects.toThrow("OpenAI returned an invalid definition");

  const limited = tablet(() => Promise.reject(Error("OpenAI usage or rate limit reached.")));
  await expect(
    generateOnDevice(limited, { provider: "openai", model: apiModel, prompt: "x" }),
  ).rejects.toThrow("OpenAI usage or rate limit reached.");
});
