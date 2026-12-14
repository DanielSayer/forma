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
| parse | Ollama text is JSON, or the OpenAI response decodes against the strict schema. A 502 reporting an invalid definition counts as parse rather than transport. |
| structure | `parseDefinition` accepts the shape, components, operators and references. |
| semantic | `openApp` installs over the seed's live state and evaluates the visible view. |
| preserve | Edits only. The seed's live values are still visible before any interaction. |
| behaviour | Every step passes. |

**Valid** means structure and semantic passed. Preservation and behaviour are scored independently, so an edit can preserve data and still misbehave.

Provider differences matter. Ollama returns text that the browser parses. The OpenAI and ChatGPT paths decode the schema on the server and return tuples, so `raw` is in schema form and the harness also stores `decoded` so the attempt can be rescored.

### Metrics

- A **trial** is one case at one repeat. By default the runner makes one attempt. With `--retries 1`, retries re-send the same prompt only when the attempt is invalid, because a user cannot see a behaviour failure until they try the app.
- **First-pass** rates use each trial's first attempt. **Within retries** uses the first valid attempt or the last attempt.
- **Preservation** is the share of edit trials whose final attempt was valid and preserved data. Invalid edits are excluded because the runtime keeps the previous app.
- **Latency** is client wall time from request to response for first attempts, including server validation but not browser rendering. The server's own `ms` is stored as `serverMs`. **Time to valid** sums wall time across attempts up to the first valid one.
- Medians average the middle pair for even samples. The p95 uses nearest rank, the 19th smallest value in 20 trials.
- Tokens come from the provider. Totals include retries.

## Running

Install dependencies with `pnpm install`, then make sure Ollama is serving the model, by default `gpt-oss:20b`, on `127.0.0.1:11434`.

```sh
# Small dev sample, one repeat, one retry
node eval/run.ts --split dev --limit 8 --retries 1

# Full suite with repeats, refusing to run if HEAD has moved
node eval/run.ts --split all --repeats 3 --expect-commit <sha>

# Specific cases
node eval/run.ts --cases water-goal,edit-win-by-ten
```

Results go to `eval/results/<run>/`, which is ignored by git: `meta.json`, `attempts.jsonl` with one line per attempt including raw output, `summary.json` and `summary.md`. The first local request warms the model and is reported as `warmupMs` but not scored.

The runner refuses to run if measured files are dirty unless you pass `--allow-dirty`. OpenAI and ChatGPT runs require `--allow-paid` because they are billed or use plan limits. ChatGPT also needs `--model` and the browser's session handle in the `FORMA_EVAL_SESSION` environment variable, which keeps it out of argv and shell history.

### Measuring a fixed revision

Other work can move `HEAD` during a long run, so measure a baseline from a separate checkout:

```sh
mkdir ../forma-74404b1
git archive 74404b1 -o ../forma-74404b1/base.tar
tar -xf ../forma-74404b1/base.tar -C ../forma-74404b1
cd ../forma-74404b1 && pnpm install --offline --frozen-lockfile && cd -
node eval/run.ts --repo ../forma-74404b1 --commit 74404b1 --split dev --limit 8 --out eval/baselines/74404b1-<model>-sample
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

The tests verify that every seed installs and passes its own preservation checks, that each reference passes its case, and that the suite has 50 to 100 unique cases with a held-out share. They also cover failure classification: a minus button that adds is a behaviour failure, a dropped live field is semantic and a hidden value fails preservation. Further tests check provider-aware parse and transport classification, nearest-rank percentiles, and retry accounting.

## Baseline

See [Phase 1 measurements](phase-1.md) for the verified sample. A live run started during development measured `47f3d15` instead of 74404b1 because other commits landed while it was running. It was stopped and its outputs deleted. The replacement run used a clean checkout at 74404b1.

Local Ollama runs at temperature 0, so retries often repeat the same output. Repeats mainly measure GPU nondeterminism. On the development PC, `gpt-oss:20b` runs split across CPU and GPU, so other desktop load changes latency. Record machine conditions with each baseline.

## Known gaps

- **Matchers are heuristic.** Text locators can miss unusual labels, such as a team's score rendered outside its row, or accept an accidental match. References cover 19 cases. The others rely on review of dev failures. Expect some false negatives and spot-check failures before drawing conclusions.
- **Flat repeats cannot be scoped.** `in` only works when each repeated item is wrapped in a container. Some list steps then fall back to the first match.
- **No browser rendering.** The harness checks runtime controls, not React output or Playwright interaction. Rendering problems, layout and the `Preview` form-submit path are not measured.
- **Edits are single turn from fixed seeds.** Chains of create then several edits, and edits to model-generated apps, are not covered.
- **Latency stops at the response.** Rendering and time to first token are not measured. Ollama is called without streaming.
- **Paid providers were not exercised.** Their classification is tested with simulated replies only. The OpenAI base URL is fixed in `apps/web/server/openai.ts`, so no local fake can stand in.
- **Small samples.** At 47 or 21 trials, one case moves a rate by 2 to 5 points. Use repeats before treating small differences as real.
- **Custom code is not recorded.** The validation plan asks which requests need custom code. Gap cases approximate this but a per-failure capability note is still manual.
