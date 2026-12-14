import { performance } from "node:perf_hooks";
import { loadEnv, type Plugin } from "vite";
import { chatSession } from "./server/chatgpt.ts";
import { generateOpenAI, providerMessage, ProviderError } from "./server/openai.ts";

const instructions = `Build an interactive app from primitives. Respond ONLY with a compact JSON object {"name":"short title","state":{...},"view":[...nodes]}, adding "collections" and "schedules" only when used. No code or markdown. No other keys. No templates.
State values are finite numbers, strings, booleans or flat arrays of these. Use simple identifier keys. Keep all previous keys, collections, columns and types when editing. Return the full updated definition. Retained fields and records keep their live values regardless of defaults. Change behaviour through views/actions and use new fields for new data.
Structured records such as entries, logs or history use "collections":{"list":{"column":"string"|"number"|"boolean"}} plus "list":[] in state. Each record gets an automatic text id; never declare an id column. Inside a repeat of a collection read "$item.column" and "$item.id".
Each node is an array. Allowed nodes (E means expression, K means literal state key without $):
["heading",E], ["text",E], ["progress",E,E] (value,max), ["button",E,[action,...]], ["input","label",K] binds string, ["checkbox","label",K] binds boolean, ["date","label",K] binds YYYY-MM-DD string, ["time","label",K] binds HH:MM string, ["chart",K,["labelColumn","numberColumn"]] plots a collection.
Layouts ["row",[...nodes]], ["stack",[...nodes]], ["grid",[...nodes]], ["when",E,[...nodes]], ["tone",E,[...nodes]] emphasises children when E is true, ["repeat",K,[...nodes]] iterates a list with "$item" and "$index". Never nest repeats. Children always a nonempty array of node arrays. The title appears automatically. For several screens use a "screen" string field, when blocks comparing it and buttons that set it.
Inside a collection repeat, bind a checkbox to "$item.booleanColumn" to edit it. Inside scalar repeat only, ["checkbox","$item","$item"] displays the item and tracks a separate checkmark for each row. This is the sole exception to literal binding keys.
Actions ["set",K,E], ["increment",K,E], ["toggle",K], ["append",K,E], ["remove",K,E] (zero based index), ["insert",K,{"column":E,...}] adds a record with every column (record history this way), ["update",K,{"column":E,...}] and ["delete",K] only inside a repeat of that collection, affecting the current record. Execute in order. A button ALWAYS takes a list of action arrays, even for one action. Example: ["button","Save",[["append","values","$draft"],["set","draft",""]]]. Read a field before clearing it. Use "" to clear text.
"schedules":[{"everySeconds":N,"actions":[action,...]}] runs actions every N whole seconds (1 to 86400) while the app is visible, for timers and periodic updates.
Expressions: literal number/boolean/string, "$key" reads state, or operator arrays ["op",E,E] where op is add sub mul div eq gt lt and or contains concat at. Unary ["not",E], ["len",E], ["number",E] converts text. Conditional ["if",E,E,E]. ["sum","list","column"] totals a number column using literal keys. ["now"] ISO timestamp, ["today"] local YYYY-MM-DD, ["daysBetween",E,E] whole days from start to end date. No interpolation, JS or other syntax. Use concat for dynamic text. Never use $ on targets or binding keys. Use simple controls and concise labels. Every state reference must exist. Minimise output tokens.`;

export function generator(): Plugin {
  return {
    name: "forma-local",
    configureServer(server) {
      const chat = chatSession();
      server.httpServer?.once("close", chat.disconnect);
      const env = loadEnv(server.config.mode, server.config.envDir, ["OPENAI_", "FORMA_"]);
      const apiModel = env.FORMA_OPENAI_MODEL || "gpt-5.4-mini";
      server.middlewares.use("/api", async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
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
        const model = env.FORMA_MODEL || "gpt-oss:20b";
        let local = false;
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
          const {
            prompt,
            definition,
            provider = "ollama",
            session,
            model: selection,
          } = JSON.parse(body);
          switch (req.url) {
            case "/connect":
              res.end(JSON.stringify(await chat.start()));
              return;
            case "/session":
              res.end(JSON.stringify(await chat.status(session)));
              return;
            case "/disconnect":
              res.end(JSON.stringify(await chat.signOut(session)));
              return;
            case "/generate":
              break;
            default:
              res.writeHead(404).end("{}");
              return;
          }
          if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) {
            res.writeHead(400).end("{}");
            return;
          }
          if (provider === "openai" || provider === "chatgpt") {
            const key =
              provider === "chatgpt" ? await chat.access(session, selection) : env.OPENAI_API_KEY;
            if (!key)
              throw new ProviderError(
                "Set OPENAI_API_KEY in apps/web/.env.local and restart pnpm dev to use the separately billed API.",
              );
            const result = await generateOpenAI(
              key,
              provider === "chatgpt" ? selection : apiModel,
              prompt,
              definition,
            );
            res.end(JSON.stringify({ ...result, ms: Math.round(performance.now() - start) }));
            return;
          }
          if (provider !== "ollama") {
            res.writeHead(400).end("{}");
            return;
          }
          local = true;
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
        } catch (error) {
          if (!local) {
            res.writeHead(502).end(JSON.stringify({ error: providerMessage(error) }));
            return;
          }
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
