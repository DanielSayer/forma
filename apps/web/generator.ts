import { performance } from "node:perf_hooks";
import type { Plugin } from "vite";

const instructions = `Build an interactive app from primitives. Respond ONLY with a compact JSON object {"name":"short title","state":{...},"view":[...nodes]}. No code or markdown. Only these three keys. No templates.
State values are finite numbers, strings, booleans or flat arrays of these. Use simple identifier keys. Keep all previous keys and types when editing. Return the full updated definition. Retained fields keep their live values regardless of defaults. Change behaviour through views/actions and use new fields for new data.
Each node is an array. Allowed nodes (E means expression, K means literal state key without $):
["heading",E], ["text",E], ["progress",E,E] (value,max), ["button",E,[action,...]], ["input","label",K] binds string, ["checkbox","label",K] binds boolean.
Layouts ["row",[...nodes]], ["stack",[...nodes]], ["grid",[...nodes]], ["when",E,[...nodes]], ["repeat",K,[...nodes]] iterates a list with "$item" and "$index". Never nest repeats. Children always a nonempty array of node arrays. The title appears automatically.
Inside repeat only, ["checkbox","$item","$item"] displays the item and tracks a separate checkmark for each row. This is the sole exception to literal binding keys.
Actions ["set",K,E], ["increment",K,E], ["toggle",K], ["append",K,E], ["remove",K,E] (zero based index). Execute in order. A button ALWAYS takes a list of action arrays, even for one action. Example: ["button","Save",[["append","values","$draft"],["set","draft",""]]]. Read a field before clearing it. Use "" to clear text.
Expressions: literal number/boolean/string, "$key" reads state, or operator arrays ["op",E,E] where op is add sub mul div eq gt lt and or contains concat at. Unary ["not",E], ["len",E]. Conditional ["if",E,E,E]. No interpolation, JS, objects or other syntax. Use concat for dynamic text. Never use $ on targets or binding keys. Use simple controls and concise labels. Every state reference must exist. Minimise output tokens.`;

export function generator(): Plugin {
  return {
    name: "forma-local",
    configureServer(server) {
      server.middlewares.use("/api/generate", async (req, res) => {
        res.setHeader("Content-Type", "application/json");
        const origin = req.headers.origin;
        if (
          req.method !== "POST" ||
          !origin ||
          !["http://localhost", "http://127.0.0.1", "http://[::1]"].some(
            (host) => origin === host + ":" + req.socket.localPort,
          ) ||
          new URL(origin).host !== req.headers.host ||
          req.headers["content-type"] !== "application/json"
        ) {
          res.writeHead(403).end("{}");
          return;
        }
        const model = process.env.FORMA_MODEL || "gpt-oss:20b";
        const start = performance.now();
        try {
          let body = "";
          req.setEncoding("utf8");
          for await (const chunk of req) {
            body += chunk;
            if (body.length > 100000) {
              res.writeHead(413).end(JSON.stringify({ error: "Request too large" }));
              return;
            }
          }
          const { prompt, definition } = JSON.parse(body);
          if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) {
            res.writeHead(400).end("{}");
            return;
          }
          const reply = await fetch("http://127.0.0.1:11434/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: AbortSignal.timeout(180000),
            body: JSON.stringify({
              model,
              stream: false,
              think: model.startsWith("gpt-oss") ? "low" : false,
              format: "json",
              options: { temperature: 0, num_predict: 2048, num_ctx: 4096 },
              messages: [
                { role: "system", content: instructions },
                ...(definition
                  ? [
                      {
                        role: "system",
                        content:
                          'When editing, reuse existing expressions. Derive dynamic counts with ["len","$values"] using the actual list key. For labelled counts use ["concat","Total: ",["len","$values"]]. Operators are never field references.',
                      },
                    ]
                  : []),
                { role: "user", content: JSON.stringify({ definition, request: prompt }) },
              ],
            }),
          });
          if (!reply.ok) throw Error();
          const data = await reply.json();
          res.end(
            JSON.stringify({
              raw: data.message.content,
              model,
              input: data.prompt_eval_count,
              output: data.eval_count,
              ms: Math.round(performance.now() - start),
            }),
          );
        } catch {
          res.writeHead(502).end(
            JSON.stringify({
              error:
                "Could not generate with " +
                model +
                ". Check Ollama is running and the model is installed, then retry.",
            }),
          );
        }
      });
    },
  };
}
