import { performance } from "node:perf_hooks";
import { apiModel as defaultApiModel } from "./server/apiModel.ts";
import { loadEnv, type Plugin } from "vite";
import { chatSession } from "./server/chatgpt.ts";
import { allowedRequest } from "./server/origin.ts";
import { decideOpenAI, generateOpenAI, providerMessage, ProviderError } from "./server/openai.ts";

// Requests must name a provider so an outdated client never lands on separately billed API usage.
const unsupportedProvider = "Choose OpenAI API or ChatGPT plan in AI settings, then retry.";

export function generator(): Plugin {
  return {
    name: "forma-local",
    configureServer(server) {
      const chat = chatSession();
      server.httpServer?.once("close", chat.disconnect);
      const env = loadEnv(server.config.mode, server.config.envDir, ["OPENAI_", "FORMA_OPENAI_"]);
      const apiModel = env.FORMA_OPENAI_MODEL || defaultApiModel;
      server.middlewares.use("/api", async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Content-Type", "application/json");
        if (!allowedRequest(req)) {
          res.writeHead(403).end("{}");
          return;
        }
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
            input,
            provider,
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
            case "/decide":
              break;
            default:
              res.writeHead(404).end("{}");
              return;
          }
          const invalid =
            req.url === "/decide"
              ? input === undefined || input === null
              : typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000;
          if (invalid) {
            res.writeHead(400).end("{}");
            return;
          }
          if (provider !== "openai" && provider !== "chatgpt") {
            res.writeHead(400).end(JSON.stringify({ error: unsupportedProvider }));
            return;
          }
          const key =
            provider === "chatgpt" ? await chat.access(session, selection) : env.OPENAI_API_KEY;
          if (!key)
            throw new ProviderError(
              "Set OPENAI_API_KEY in apps/web/.env.local and restart pnpm dev to use the separately billed API.",
            );
          // Keep billing metadata separate from decisions, including replies that fail decoding.
          const reportUsage = (usage: object) =>
            res.setHeader("X-Forma-Usage", JSON.stringify(usage));
          const model = provider === "chatgpt" ? selection : apiModel;
          if (req.url === "/decide") {
            res.end(JSON.stringify(await decideOpenAI(key, model, input, undefined, reportUsage)));
            return;
          }
          const result = await generateOpenAI(
            key,
            model,
            prompt,
            definition,
            undefined,
            reportUsage,
          );
          res.end(JSON.stringify({ ...result, ms: Math.round(performance.now() - start) }));
        } catch (error) {
          res.writeHead(502).end(JSON.stringify({ error: providerMessage(error) }));
        }
      });
    },
  };
}
