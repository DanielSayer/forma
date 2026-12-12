import { expect, test } from "vitest";
import { openApp, render, run } from "@forma/runtime";
import { generateOpenAI } from "../server/openai";
import { decode } from "../server/structured";

const definition = {
  name: "Total",
  state: [{ key: "n", value: 0 }],
  view: [
    {
      layout: "row",
      children: [
        { display: "text", value: { op: "add", args: ["$n", 1] } },
        { button: "Next", actions: [{ action: "increment", target: "n", value: 2 }] },
      ],
    },
  ],
};
function stream(event: unknown) {
  return new Response("data: " + JSON.stringify(event) + "\n\n", {
    headers: { "Content-Type": "text/event-stream" },
  });
}

test("a completed structured response compiles to working local actions and preserves state on edit", async () => {
  const result = await generateOpenAI(
    "fixture",
    "test-model",
    "Change it",
    undefined,
    async (_, init) => {
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({
        model: "test-model",
        stream: true,
        store: false,
        text: {
          format: { type: "json_schema", strict: true, schema: { additionalProperties: false } },
        },
      });
      return stream({
        type: "response.completed",
        response: {
          model: "test-model",
          usage: { input_tokens: 12, output_tokens: 30 },
          output: [
            {
              type: "message",
              content: [{ type: "output_text", text: JSON.stringify(definition) }],
            },
          ],
        },
      });
    },
  );
  expect(result.output).toBe(30);
  const app = openApp(result.definition, { n: 4 });
  const button = render(app)[0].children![1];
  expect(render(run(app, button.actions!))[0].children![0].label).toBe("7");
});

test("a truncated stream cannot replace an application", async () => {
  await expect(
    generateOpenAI("fixture", "model", "Test", undefined, async () =>
      stream({ type: "response.output_text.delta", delta: "{}" }),
    ),
  ).rejects.toThrow("ended");
});

test("rejects duplicate state keys and undeclared references", () => {
  expect(() =>
    decode(JSON.stringify({ ...definition, state: [...definition.state, ...definition.state] })),
  ).toThrow("Duplicate");
  expect(() => openApp(decode(JSON.stringify({ ...definition, state: [] })))).toThrow(
    "Unknown state",
  );
});
