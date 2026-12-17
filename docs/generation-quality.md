# Generation quality

## Development failures, 17 December 2026

The [Phase 3.1 baseline](phase-3-1.md) had 12 supported development failures. We changed the generated application format, runtime and scoring before running those same prompts once each on Windows with Node 26.7.0 and the OpenAI API. We made no held-out requests.

| Evidence | Behaviour checks passed | What it measures |
| --- | ---: | --- |
| [Fresh GPT-6 Luna responses](../eval/baselines/2026-12-17-luna-repairs/summary.json) at `e04c7f2` | 8/12 | One live attempt per previously failing request, no retries |
| [Replay of the same 12 outputs](../eval/baselines/2026-12-17-luna-repairs/replayed.json) at `a3b201f` | 12/12 | Compatibility after the four remaining failures were investigated |
| Replay of the original 44 supported development outputs | 40/44 | Original definitions under the revised runtime and checks, previously 32/44 |

The live run used 21,452 input and 5,916 output tokens. The estimate was US$0.0051 using the same rates as the baseline. Both replays used zero additional calls. The targeted sample and changed checks cannot establish a new overall success rate.

Two fresh responses cleared a text input after saving its value. Generated text clears now become ordinary empty-string assignments. The turn tracker used a standalone heading, so the evaluator now follows both displayed turns and the round change. The checklist edit moved the controls to an empty collection. Compatible text and checkbox pairs now use the original list when the input binding matches. The browser tests exercise reload and undo after subsequent changes.

Other fixes address currency literals, record names, clearing lists, multiline logs and revised defaults. The evaluator now re-reads controls between presses, recognises checkbox labels in the same row and checks that emphasis moves to a new leader. The original reading log, timer, clear-list and leaderboard outputs still fail on replay. Fresh outputs for those four passed after the final repairs. The reading-log check covers immediate additions and counts, not a calendar year rollover.

To replay, copy the [archived development run](../eval/baselines/2026-12-17-luna-repairs/summary.json) directory under `eval/results/` and run `node eval/rescore.ts` on that copy. Rescoring rewrites the copy. Keep the original live report intact.

## Local trial, 14 December 2026

Each table shows one attempt per request, with a fresh Chromium context per creation on Windows. Forma ran on port 5191 with local Ollama `gpt-oss:20b` (model 17052f91a42e, 4096 context, temperature 0, low reasoning). The machine has a Ryzen 7 5800X3D and an RTX 3060 Ti. Ollama reported a 56% CPU and 44% GPU split. Elapsed time runs from pressing Enter to the first visible app or error, or until the edit cleared the prompt. Token counts come from Ollama. The response was buffered, so time to first token is unavailable.

1. “Make a scoreboard for Daniel and Sarah. First to 10 wins.”
2. “Make a scoreboard for Daniel and Sarah.”
3. “Count loads of laundry. Show the total and tell me when I reach two.”
4. After two loads and a reload, “Change the goal to three and keep the current count.”

| Original build | Model | Input / output tokens | Elapsed | Observed result |
| --- | --- | --- | --- | --- |
| 1 | Cold | 848 / 176 | 28.91 s | Rejected a single text node directly inside `when`. The proposed view also lacked numeric scores. |
| 2 | Warm | 842 / 144 | 7.26 s | Rendered names, zeros and buttons. No tap checked on this run. |
| 3 | Warm | 850 / 109 | 6.44 s | Rejected the inclusive comparison `gte`. |

| Final build | Model | Input / output tokens | Elapsed | Observed result |
| --- | --- | --- | --- | --- |
| 1 | Warm | 999 / 189 | 9.71 s | Sarah advanced through 1 and 9. At 10 both controls disappeared and “Sarah wins!” appeared. Reload retained Daniel 0, Sarah 10 and the winner. The point buttons had confusing labels, “Daniel Wins” and “Sarah Wins”. |
| 2 | Warm | 993 / 138 | 6.28 s | The raw labels contained embedded references. Sarah +1 changed the visible score from 0 to 1 to 2. Reload showed 0 and 2. |
| 3 | Warm | 1001 / 115 | 5.61 s | Single-node branches worked. Add Load changed the total to 1, then 2. At 2 “Goal reached!” appeared and the button disappeared. The request did not explicitly ask to stop counting. |
| 4 | Warm | 1148 / 120 | 6.13 s | The total stayed at 2, the message disappeared and Add Load returned. After reload a tap showed 3 and “Goal reached!”. |

These were development prompts used to refine the instructions. They give no independent reliability estimate. None of the final runs met the five-second goal. The cold and warm timings are not directly comparable.

During tuning, eight other warm attempts at request 1 produced incomplete or invalid results. Four allowed further scoring or omitted visible totals or outcomes. Two used bare field names in numeric comparisons, one used an unsupported symbolic operator and one repeated keys until the 2048-token cap (108.98 s). Two earlier warm runs of requests 2, 3 and 4 each updated and retained the values correctly. Each submission used one inference with no automatic retry.

## Deterministic checks

The browser fixtures substitute only the generation response. Before the fix, a four-element `when` failed with “Too many arguments for when” and a label stayed at `Loads washed: $loads` after a tap. The runtime test also reproduced the literal `Sarah: $Sarah`. The fixtures now check the winner at ten, reload, and a laundry rule edit with a retained count.

Only incoming definitions get these repairs. Display references become concatenations, an explicit pair of branch lists becomes two complementary conditions, and a bare name in a numeric comparison must match an existing numeric field to become a reference. Saved apps still use the original parser. This preserves literal labels on existing apps, including previously frozen text. Validation cannot infer an omitted rule or guarantee good button labels.
