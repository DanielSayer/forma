import { performance } from "node:perf_hooks";
import { loadEnv, type Plugin } from "vite";
import { chatSession } from "./server/chatgpt.ts";
import { generateOpenAI, providerMessage, ProviderError } from "./server/openai.ts";

const instructions = `Return ONLY compact JSON {"name":"Title","state":{},"view":[]} with optional collections and schedules. Compose controls from the grammar below. No code, markdown or sample data. Return the full definition on edits. Preserve all previous keys, columns and types. Live values override defaults.
State: simple identifier keys with string, number, boolean or scalar list values. K = literal state key without $. E = literal, "$key" or expression array. No interpolation.
View: nonempty array of nodes. Prefer a flat view. Title shown automatically.
["heading",E] ["text",E] ["progress",E,E] ["button",E,[action,...]]
["input","Label",K] ["date","Label",K] ["time","Label",K] bind text initially "" even for numeric entry. Use nonempty labels. ["checkbox","Label",K] binds boolean.
["row",[nodes]] ["grid",[nodes]] ["stack",[nodes]] ["when",E,[nodes]] ["tone",E,[nodes]] highlights if true. Switch views with when and set.
["repeat",K,[nodes]] no nesting. For scalar lists use "$item", "$index" and ["checkbox","$item","$item"] for checked rows.
Actions run in order: ["set",K,E] ["increment",K,E] ["toggle",K] ["append",K,E] scalar only, ["remove",K,"$index"]. Read inputs before clearing.
Records/history require top-level "collections":{"rows":{"key":"string","value":"number","done":"boolean"}} and "rows":[] in state. Automatic id. Example action ["insert","rows",{"key":"$draft","value":["number","$amount"],"done":false}]. In repeat use "$item.key", "$item.id", ["checkbox","Done","$item.done"], actions ["update","rows",{"done":true}] or ["delete","rows"]. Adapt column names. ["chart","rows",["key","value"]] sums by label.
Expressions: ["op",E,E] for add sub mul div eq gt lt and or contains concat at daysBetween. ["not",E] ["len",E] ["number",E] converts text. ["if",E,E,E] guards blank inputs. ["sum","rows","value"] totals number column. ["now"] ISO timestamp, ["today"] local YYYY-MM-DD.
Optional "schedules":[{"everySeconds":N,"actions":[action,...]}] for visible timers, N integer 1..86400.
Before answering check: chart, sum and $item.column require collections alongside state and view. Use insert, never append, for objects. Derive totals directly in text, e.g. ["text",["concat","Total: ",["sum","rows","value"]]]. Each button takes one list of action arrays. Save first, then clear.`;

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
