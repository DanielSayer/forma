import type { Runtime } from "./drive.ts";
import { fatal, score } from "./score.ts";
import type { Abort, Attempt, Case, Reply, Split } from "./types.ts";

export type Plan = {
  runId: string;
  provider: string;
  selected: { split: Split; test: Case }[];
  repeats: number;
  retries: number;
  maxRequests: number;
};

export type Trials = { attempts: Attempt[]; requests: number; abort?: Abort };

// Runs every case per repeat, stopping before a failure every later request would repeat.
export async function trials(
  plan: Plan,
  runtime: Runtime & { parseDefinition(input: unknown): unknown },
  request: (prompt: string, definition?: unknown) => Promise<Reply>,
  onAttempt: (record: Attempt) => void = () => {},
): Promise<Trials> {
  const attempts: Attempt[] = [];
  let requests = 0;
  for (let repeat = 0; repeat < plan.repeats; repeat++) {
    for (const { split, test } of plan.selected) {
      // Sends the compiled definition, exactly as the browser sends app.definition.
      const definition =
        test.seed && runtime.openApp(test.seed.definition, test.seed.state).definition;
      for (let attempt = 1; attempt <= plan.retries + 1; attempt++) {
        const at = { case: test.id, repeat, attempt };
        if (requests >= plan.maxRequests) {
          const reason = `Reached --max-requests ${plan.maxRequests}`;
          return { attempts, requests, abort: { kind: "limit", reason, ...at, requests } };
        }
        requests++;
        let reply: Reply;
        try {
          reply = await request(test.prompt, definition);
        } catch (e) {
          const reason = (e as Error).message;
          return { attempts, requests, abort: { kind: "error", reason, ...at, requests } };
        }
        const kind = fatal(reply);
        if (kind) {
          const reason = reply.body.error ?? `HTTP ${reply.status}`;
          const { input, output } = reply.body;
          const abort = { kind, reason, ...at, status: reply.status, requests, input, output };
          return { attempts, requests, abort };
        }
        const result = score(runtime, test, reply);
        const record: Attempt = {
          ...result,
          run: plan.runId,
          case: test.id,
          split,
          category: test.category,
          edit: Boolean(test.seed),
          gap: Boolean(test.gap),
          repeat,
          attempt,
          provider: plan.provider,
          model: reply.body.model,
          status: reply.status,
          input: reply.body.input,
          output: reply.body.output,
          serverMs: reply.body.ms,
          wallMs: reply.wallMs,
          raw: reply.body.raw,
          // OpenAI paths decode server-side, so their raw text alone cannot be rescored.
          decoded: reply.body.definition,
        };
        attempts.push(record);
        onAttempt(record);
        // Retry only failures detected before the app would be installed.
        if (result.valid) break;
      }
    }
  }
  return { attempts, requests };
}
