# Phase 1 measurements, 14 December 2026

The browser can run typed records, history, computed values, charts, several views and timers. Local generation still falls short of the reliability and speed targets. In particular, a working runtime fixture does not establish that a model will produce that definition.

## Matched sample

The [suite](evaluation.md) has 68 requests. I ran the same three creations and three edits against a clean checkout of 74404b1 and the Phase 1 code at f408396. The baseline was measured retrospectively after implementation began. Both runs used local Ollama gpt-oss:20b on the same Windows machine, Node 26.7.0, temperature zero, one warm-up, one attempt per case and zero retries. No subscription or API calls were made. These are development cases used during tuning. Three are close to onboarding suggestions.

| Measure | 74404b1 | f408396 |
| --- | ---: | ---: |
| First-pass structural | 5/6 | 6/6 |
| Installs and evaluates | 5/6 | 6/6 |
| Behaviour | 4/6 | 5/6 |
| Preserved visible data in valid edits | 3/3 | 3/3 |
| Creation median / p95 | 6.102 / 8.898 s | 5.022 / 6.492 s |
| Edit median / p95 | 4.085 / 5.875 s | 3.610 / 5.450 s |
| Overall median / p95 | 5.188 / 8.898 s | 4.737 / 6.492 s |
| Input / output tokens | 3,673 / 699 | 5,494 / 643 |
| Unscored warm-up | 3.465 s | 3.661 s |

Latency ends at the HTTP response, before rendering. With three trials per operation the p95 is the maximum. The development machine was in normal use and load was not controlled. Token counts exclude warm-up. Local inference incurred no provider bill. No dollar estimate for other providers is implied.

The baseline rejected a wrapped field reference in the tally. The final run handled the tally. Both runs changed a goal's default to 10 while retaining the live goal of 8. All three checked edit values survived, which does not establish zero loss across all inputs. One intermediate shorter prompt (5c70e85) passed behaviour on only 1/6. Restoring scalar examples and clarifying rule edits brought that to 5/6 at aa88ab1 and f408396.

## Other live samples

| f408396 sample | Structural and semantic | Behaviour | Median / p95 | Tokens in / out |
| --- | ---: | ---: | ---: | ---: |
| First four held-out requests | 3/4 | 3/4 | 5.757 / 26.422 s | 3,421 / 978 |
| Practice history, countdown and temperature conversion | 0/3 | 0/3 | 19.027 / 21.591 s | 2,551 / 1,184 |

Across these three distinct samples, 9/13 installed and 8/13 passed behaviour. These figures do not estimate performance across all 68 cases. Targets remain 98% structural, 90% behavioural, under five seconds for simple creation and under three seconds for edits.

The history response referenced an undeclared collection. Both other responses used invalid conditional syntax. Four earlier exploratory practice-log requests in Chromium also failed validation. An earlier timer response became usable when replayed after adding decrement support. That replay counts as a fixture only. Held-out results were reviewed in aggregate only. The earlier aa88ab1 held-out run passed 2/4.

## Reproduction

Run from the repository root. The recorded directories contain live responses to synthetic prompts, metadata and summaries. The baseline used an earlier source hash covering the generator, structured decoder, OpenAI client, definition and execution files. Later hashes include all server and runtime sources. Run the generation commands only with the historical checkout and its original local provider. The current runner uses OpenAI and requires explicit billing approval. The stored summaries use the same median calculation for both runs.

```sh
node eval/compare.ts eval/baselines/f408396 eval/baselines/74404b1
node eval/run.ts --cases water-goal,packing-list,door-tally,edit-counter-step,edit-packing-count,edit-water-goal
node eval/run.ts --cases practice-history,timer-teeth,celsius
node eval/run.ts --split heldout --limit 4
```

## Browser and integration verification

`pnpm check` passed with 111 Vitest tests, lint, formatting, typechecking and production build. `pnpm test:e2e` passed all 16 Chromium tests. Independent Terra journeys used fresh contexts with synthetic generation responses on desktop and 320px and 375px touch layouts. They exercised editing, focus mode, duplicate records, timers, reload, rejected output and undo. The touch review identified disappearing labels. A regression test confirmed the fix at 360px. Three parallel clock tests also passed after fixing a stale storage check between ticks.

Timers run in the visible browser and restart on reload. Undo retains one definition and preserves added data. Stale tabs check the saved snapshot before writing. Local storage is not a transactional multi-user database. Live ChatGPT authentication and OpenAI generation were not tested.
