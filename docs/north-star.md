# Forma North Star

**What would you like me to do?**

Turn an inexpensive Android phone or tablet into a household assistant people can teach by talking to it. When someone needs a tool, Forma builds it. Tomorrow they can use it, ask about it or change it without explaining everything again.

The clearest sign of success is a household returning to a tool it made, using it in seconds and adapting it as life changes. Count successful repeat use and retained data alongside successful creation.

## A day in the kitchen

"We keep forgetting whether we fed the dog. Help us track it." Forma creates a small tool. "Put that on Home." Later, "I just fed him" records a feeding. Someone else asks "Has the dog eaten?" and hears the answer while the screen shows the time.

"Actually, he eats morning and night" changes the routine and keeps the history. Eventually, "Remind us at eight if nobody has fed him" should work even when the screen is asleep. Until the device can deliver that reliably, say what it can do. A scheduled foreground app opening cannot fulfil this promise.

This should be useful without connected appliances. The examples here are acceptance scenarios. Never ship a predefined dog tracker, scoreboard or prompt-specific workaround.

## One conversation, four kinds of request

| Request | Outcome | Invariant |
| --- | --- | --- |
| Create a scoreboard | Compose a persistent app from generic building blocks | Validate before installing |
| Give Sarah five points | Invoke an action against the current score | Same effect as touch, no definition revision |
| Who is winning? | Answer from current values, including ties | Read only, no invented data |
| Add a win-by-ten rule | Change the definition | Preserve compatible data and allow undo |

Use the same capabilities from Home, inside an app and via speech. A household tool remains available even when closed and unpinned. Resolve the target from context. If two apps or players plausibly match, ask a short question before changing anything. If an action is unsupported, explain the limit. A failed action must never silently turn into an app edit.

Use the connected agent to understand conversation across the household. The focused window is a hint. Let generated tools expose readable values and safe controls through the existing runtime. Keep model output compact, validated and bounded. Give a remote provider only the context required. Keep touch and persistence local. Conversational intelligence can require a connection.

## Design for a shared screen

- Put the household's useful information and frequent controls first. Keep diagnostics and provider settings accessible out of the way.
- A glance should answer a question from across the room. A widget should support the frequent action in one tap. Opening the full app should reveal detail. All three use the same live data.
- At 1024 × 600, check whether people can see a useful value, use its control and reach the assistant without scrolling. Also test a narrow phone. Keep touch available whenever voice fails.
- Give brief feedback showing what changed. Make mistakes recoverable. Avoid exposing private data or speaking sensitive information by default on a shared device.

## The game-night acceptance test

1. Ask for a scoreboard for Daniel, Sarah, Josh and Emily. First to 100 wins. Check the names, visible scores and actual winning rule.
2. Tap Sarah's +1, then say "Give Sarah five points." Verify six on screen, including on the pinned widget. The app version stays the same.
3. "Give everyone else two." Ask "Who's winning?" Verify Sarah leads by four without modifying data.
4. "Actually, win by ten." Preserve the scores. At 100 against 95 the game must continue. At 105 against 95 it should finish.
5. Pin to Home, restart the device and ask for the score. Start a new game and keep a leaderboard across games.

This is the destination. Deliver it in small working steps. Repeat the core loop with an unrelated tool to catch accidental specialisation. A browser reload is useful evidence for the prototype. Verify device restart separately.

## What to build next

1. **Make existing apps usable through conversation.** Start with one action and one question, prove the live result and persistence, then support a second kind of tool. In parallel, improve generation correctness and make Home useful on a small display.
2. **Try it on inexpensive hardware early.** Install a normal Capacitor APK as the Android launcher. Try push-to-talk, offline recognition, Android TTS and persistence through restart. Measure microphone quality, latency, power and thermal behaviour before promising always-on listening.
3. **Earn repeat use.** Live with the device for a week. Record where a household reaches for a phone, repeats a command or loses trust. Prioritise the resulting gaps in history, reminders, background execution and glanceable information.
4. **Expand when a real routine needs it.** Add cross-app workflows, integrations or sandboxed code only when a concrete need justifies their cost.

## Measure the outcome

Treat these as experiments. Aim for visible touch feedback under 100 ms, recognised local commands under 200 ms, inference-assisted actions under two seconds and simple creation under five seconds at 30 output tokens per second. Time from submitted text to usable result. Report speech latency separately. Five seconds allows at most 150 generated tokens before overhead. Prefer one inference for simple creation.

Record model, hardware, warm or cold run, token counts, elapsed time, attempts and behavioural successes. Separate live trials from deterministic fixtures. A valid definition with a frozen score is a failure. Exercise the control, check the rendered result, edit, reload and check again. Never claim reliability from one fast sample.

## How to decide what ships

Before adding a primitive or abstraction, name the everyday request it unlocks and the observable result that proves it works. Favour a clear solution for common cases, honest limits for the rest and strong safeguards against losing data. Finish a usable interaction before expanding scope. Follow [the repository guidelines](../AGENTS.md) for tests and commits. Keep [product examples](product.md) and [implementation notes](phase-2.md) distinct from future goals.
