# Generation evaluation

Phase 1 of the [validation plan](validation.md#2-can-a-model-create-them-quickly-and-reliably) needs repeatable numbers for whether a request produces a valid app, whether that app behaves as asked, whether edits keep live data, and how long and how many tokens it takes. The harness in `eval/` measures those against the real generation path.

## What runs

`eval/run.ts` starts the target checkout's own Vite dev server and posts each prompt to `/api/generate` with the same origin checks, prompt, provider settings and decoding the browser uses. It loads that checkout's `@forma/runtime` through Vite and scores responses with it. Nothing in the generation path is mocked or copied, so the harness can measure any revision passed with `--repo`.

Each run records the commit, whether measured files are dirty, and a hash of `apps/web/generator.ts`, `apps/web/server/*.ts` and `packages/runtime/src/*.ts`. Compare runs by that hash, not by date.

## Suite

`eval/cases/` holds 68 cases with 47 development requests and 21 held out. Of these, 19 are edits and 4 are capability gaps.

- **Create** cases are realistic household requests: trackers, scoreboards, lists, checklists, rotations, simple calculators and logs.
- **Edit** cases start from a hand-written seed app in `seeds.ts` whose live values differ from its defaults. The harness sends the compiled definition, as the browser does, then installs the result over the seed's live state. They include the product examples "Show how many items are on the list", "Actually, we need to win by ten" and "Keep a leaderboard across games".
- **Gap** cases ask for something the runtime does not support yet, such as randomness, changing live values by prompt or counting checked rows. They are reported separately and never count toward headline rates.

The evaluator can click buttons, fill inputs, tick checkboxes, advance scheduled actions in simulated seconds and check visible text, progress or chart data. Locators are case-insensitive regular expressions over labels, so they do not depend on the state keys a model chooses. `in` scopes a step to the smallest container whose text matches, such as one team's row. Numbers use `num()` so `3` does not match `+3` or `13`.

`references.ts` holds hand-written definitions for 19 cases. Tests prove each passes its case, which shows the checks are reachable with the runtime and accept a reasonable layout. They pass against both 74404b1 and the current runtime.

### Held-out rules

Held-out cases measure generalisation to requests nobody tuned for. While changing prompts, the parser or the runtime, run `--split dev` and read individual dev failures freely. Read only aggregate held-out numbers. If you inspect a held-out output or fix a held-out check because of one, move that case to `dev.ts` and write a replacement. Add new held-out cases before looking at any results for them.

## Scoring

Each attempt fails at the first stage that does not pass:

| Stage | Passes when |
| --- | --- |
| transport | The endpoint returns 200. |
| parse | The OpenAI response decodes against the strict schema. A 502 reporting an invalid definition counts as a parse failure. |
| structure | `parseDefinition` accepts the shape, components, operators and references. |
| semantic | `openApp` installs over the seed's live state and evaluates the visible view. |
| preserve | Edits only. The seed's live values are still visible before any interaction. |
| behaviour | Every step passes. |

**Valid** means structure and semantic passed. Preservation and behaviour are scored independently, so an edit can preserve data and still misbehave.

The server converts OpenAI responses to runtime tuples. The harness saves both the schema response in `raw` and the tuples in `decoded` for rescoring. It can also rescore archived runs containing only raw JSON definitions.

### Metrics

- A **trial** is one case at one repeat. By default the runner makes one attempt. With `--retries 1`, retries re-send the same prompt only when the attempt is invalid, because a user cannot see a behaviour failure until they try the app.
- **First-pass** rates use each trial's first attempt. **Within retries** uses the first valid attempt or the last attempt.
- **Preservation** is the share of edit trials whose final attempt was valid and preserved data. Invalid edits are excluded because the runtime keeps the previous app.
- **Latency** is client wall time from request to response for first attempts, including server validation but not browser rendering. The server's own `ms` is stored as `serverMs`. **Time to valid** sums wall time across attempts up to the first valid one.
- Medians average the middle pair for even samples. The p95 uses nearest rank, the 19th smallest value in 20 trials.
- Tokens come from the provider. Totals include retries.

## Running

Install dependencies with `pnpm install`. The default uses the OpenAI API key configured in `apps/web/.env.local`. Preview the worst-case request count with `--dry-run`. Paid runs require both `--allow-paid` and a positive `--max-requests` covering every case, repeat and possible retry. This caps calls only. Output tokens and the final bill can vary.

```sh
# Preview the full suite without credentials or billing
node eval/run.ts --split all --dry-run

# Full first-pass baseline, including capability gaps
node eval/run.ts --split all --allow-paid --max-requests 68

# Small dev sample, one repeat, one retry
node eval/run.ts --allow-paid --split dev --limit 8 --retries 1 --max-requests 16

# Full suite with repeats, refusing to run if HEAD has moved
node eval/run.ts --allow-paid --split all --repeats 3 --max-requests 204 --expect-commit <sha>

# Specific cases
node eval/run.ts --allow-paid --cases water-goal,edit-win-by-ten --max-requests 2
```

Results go to `eval/results/<run>/`, which is ignored by git: `meta.json`, `attempts.jsonl` with one line per attempt including raw output, `summary.json` and `summary.md`. Every request counts towards the run. There is no warm-up call.

The runner refuses to run if measured files are dirty unless you pass `--allow-dirty`. OpenAI and ChatGPT runs require `--allow-paid` because they are billed or use plan limits. To use a ChatGPT plan, supply `--provider chatgpt` with `--model` and the browser's session handle in the `FORMA_EVAL_SESSION` environment variable, which keeps it out of argv and shell history.

For an API estimate, supply both `--input-usd-per-mtok` and `--output-usd-per-mtok` with current USD prices per million tokens. Check the [provider rates](https://developers.openai.com/api/docs/pricing) for the model and tier before running. Estimates count reported tokens at the supplied rates, omit cache discounts and flag missing usage. They cannot establish the actual bill. Subscription runs omit cost estimates.

Credentials, model access, quota and rate limit failures stop generation. The command exits unsuccessfully and saves partial results. The unfinished trial is excluded from success rates. Its calls still count towards usage. Check the abort reason before spending more.

## Rendered conversations

Install Chromium with `pnpm --filter @forma/web exec playwright install chromium`. Run from the repository root.

```sh
# No external calls. Exercises the runner and UI with simulated replies.
node apps/web/scripts/evaluate.ts --fixture

# Billed OpenAI API. One shared cap for both scenarios and all repeats.
node apps/web/scripts/evaluate.ts --allow-paid --max-requests 32
```

The live command requires a clean checkout and uses the browser's API configuration. The same optional price flags apply. Each command has its own limit. For a 100-call allowance, reserve 68 calls for generation and 32 for conversations. Stop after an access or quota error in either run.

Each scenario starts in a fresh 1024 ? 600 Chromium context. A scoreboard and a packing list test creation, touch, live actions, questions, edits, reload and unsupported requests. The scoreboard adds ambiguity and a win-by-two finish. An unsuccessful turn stops its scenario. The runner tries the other scenario unless it runs out of calls or detects a provider access or quota error. Use `--repeats N` for independent trials.

See `eval/results/conversation-<time>/` for metadata, `turns.jsonl` and `summary.json`. Each turn records the visible app text, reply, model calls, token counts when reported and time from pressing Enter until the prompt settles on a rendered frame. Verification taps and reloads happen after timing. Latency summaries use successful turns only. A missing later turn was never exercised. Review the text on failures because a different layout or a valid paraphrase can fool these checks. Fixture timings include no inference and are unsuitable for performance comparisons.

## Generation workflow

### Measuring a fixed revision

Other work can move `HEAD` during a long run, so measure a baseline from a separate checkout:

```sh
mkdir ../forma-74404b1
git archive 74404b1 -o ../forma-74404b1/base.tar
tar -xf ../forma-74404b1/base.tar -C ../forma-74404b1
cd ../forma-74404b1 && pnpm install --offline --frozen-lockfile && cd -
node eval/run.ts --allow-paid --repo ../forma-74404b1 --commit 74404b1 --split dev --limit 8 --max-requests 8 --out eval/baselines/74404b1-<model>-sample
```

`--commit` labels a snapshot without git metadata. For a clone, use `--expect-commit 74404b1` instead. To check the case suite against that revision's runtime, run the tests with `FORMA_EVAL_RUNTIME=../forma-74404b1/packages/runtime/src`.

### After a run

```sh
node eval/compare.ts eval/results/<run> eval/baselines/<baseline>
node eval/rescore.ts eval/results/<run>
```

`compare.ts` prints headline metrics side by side and warns if the case selections differ. `rescore.ts` reapplies current checks to stored outputs after a check is fixed. It warns if the runtime hash differs from the run's, because validity depends on the runtime. It never changes which attempts were retried.

### Tests

```sh
pnpm check
```

The tests verify that every seed installs and passes its own preservation checks, that each reference passes its case, and that the suite has 50 to 100 unique cases with a held-out share. They also cover failure classification: a minus button that adds is a behaviour failure, a dropped live field is semantic and a hidden value fails preservation. Further tests check the paid-run safeguard, archived responses, parse and transport classification, nearest-rank percentiles, and retry accounting.

## Baseline

See the [Phase 3.1 OpenAI API baseline](phase-3-1.md) for generation and rendered conversations. Use the archived aggregate summary for comparisons. Raw generation outputs stay local.

See [Phase 1 measurements](phase-1.md) for the verified sample. A live run started during development measured `47f3d15` instead of 74404b1 because other commits landed while it was running. It was stopped and its outputs deleted. The replacement run used a clean checkout at 74404b1.

The Phase 1 results used a local model. Record the provider, model and conditions for each new baseline before comparing latency.

## Known gaps

- **Matchers are heuristic.** Text locators can miss unusual labels, such as a team's score rendered outside its row, or accept an accidental match. References cover 19 cases. The others rely on review of dev failures. Expect some false negatives and spot-check failures before drawing conclusions.
- **Flat repeats cannot be scoped.** `in` only works when each repeated item is wrapped in a container. Some list steps then fall back to the first match.
- **Generation and conversation measure different paths.** The 68 generation cases use runtime controls, fixed edit seeds and HTTP timing. Only the two browser scenarios measure rendered conversations. Neither measures time to first token, Android speech or device restarts.
- **Provider coverage.** The live API baseline does not establish ChatGPT plan access or performance.
- **Small samples.** At 47 or 21 trials, one case moves a rate by 2 to 5 points. Use repeats before treating small differences as real.
- **Custom code is not recorded.** The validation plan asks which requests need custom code. Gap cases approximate this but a per-failure capability note is still manual.
