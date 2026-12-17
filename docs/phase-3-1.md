# Phase 3.1 live baseline, 17 December 2026

Forma produced the requested behaviour in **50 of 64 supported cases**. All 17 supported edits retained the visible data checked immediately after installation. Five still failed their behaviour checks. For example, an edit to change a water goal left the progress bar at three of eight instead of three of ten.

## Method

Windows, Ryzen 7 5800X3D, Node 26.7.0, OpenAI API `gpt-6-luna`. One attempt per case, no warm-up or retries. This was ordinary desktop use with other checks running during part of the sample. Provider cache state was unknown. The generation run started at `6c5603d`. Evaluation changes landed during the run. The measured generator, server and runtime hash stayed at `0683ae643450eb1b`. The separate Chromium run used `ca73506` and a fresh 1024 × 600 context per scenario. No speech, physical device, ChatGPT plan or reboot was tested.

## Generation

| First attempt | Passed | Median response | p95 response |
| --- | ---: | ---: | ---: |
| Supported creations | 38/47 | 3.78 s | 7.32 s |
| Supported edits | 12/17 | 2.68 s | 9.96 s |
| All supported cases | 50/64 | 3.32 s | 7.32 s |
| Capability gaps, reported separately | 1/4 | 4.1 s | 8.2 s |

61/64 passed structural and runtime validation. Three failed structure and eleven installed but failed the requested behaviour. Both structure (95.3%) and behaviour (78.1%) fell below the [targets](phase-1.md) of 98% and 90%. Development cases passed 32/44 and held-out cases passed 18/20. Samples differ in difficulty and are too small to infer a general success rate. Timings end at the HTTP response, before rendering.

The original scorer passed 48/64. Two development failures came from selecting the wrong team's buttons under separate headings and reading a button row instead of a labelled score. Both were reproduced in regression tests. Rescoring a copy at `ca73506` recovered those two passes with no new calls. Other heuristic misses remain possible. Compare future runs to the [rescored summary](../eval/baselines/2026-12-17-luna/summary.json). The [original summary](../eval/baselines/2026-12-17-luna/original.json) preserves the first result. Individual generation outputs stay local to protect the held-out set.

## Rendered conversations

The scoreboard passed all six turns. After one tap and a five-point award, Sarah led 6–0. The assistant asked which player should get an ambiguous award. The win-by-two edit kept the scores through reload. Play continued at 20–19 and Sarah won at 21–19. The assistant declined to text Josh and the score stayed put.

The checklist passed creation, a touch selection, a conversational selection and a question about remaining items. “Show how many items are packed” returned the correct answer of two in 1.56 s. The test expected a persistent edit and failed. The request was ambiguous. The subsequent reload and parking refusal were untested. The next version explicitly requests a persistent count and has only been checked with simulated replies.

| Successful turns | Scoreboard | Checklist | Calls per turn |
| --- | ---: | ---: | ---: |
| Create | 5.25 s | 5.53 s | 2 |
| Act | 2.61 s | 2.72 s | 3 |
| Ask | 1.41 s | 1.43 s | 2 |
| Edit | 9.13 s | No edit | 2 |

Both creations missed five seconds and both actions missed two. Measure more runs before drawing conclusions about typical latency. The [turn log](../eval/baselines/2026-12-17-luna/turns.jsonl) records replies, visible app text, timings and usage. The [browser summary](../eval/baselines/2026-12-17-luna/conversations.json) separates attempted turns from completed scenarios.

## Usage and next checks

The two runs used 68 + 20 of 100 approved calls, reporting 133,454 input and 43,709 output tokens. At [standard short-context rates](https://developers.openai.com/api/docs/pricing) of US$0.10 and US$0.50 per million respectively, the estimate was US$0.0352 before any caching adjustments. Account billing was not checked.

Repeat the explicit checklist edit, test a closed tool alongside a competing target and time the same actions on the tablet. Review behavioural failures around edits that leave old rules in place or allow invalid values. Keep held-out results aggregated. See the [evaluation guide](evaluation.md) to reproduce the runs.
