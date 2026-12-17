# Phase 2 personal library

## Everyday use

Ask for a new tool, a change or a reading from anywhere. The connected agent can use any saved app, including closed and unpinned ones. Focus helps resolve references such as "this". Browser generation requires the development server. The [Android launcher](android.md) contacts OpenAI directly. The [Phase 1 measurements](phase-1.md) describe its limitations.

Choose **Pin to Home** in an app window or under **Manage** in Apps, then choose **Edit Home** to arrange widgets. Each app has at most one widget. The widget presents the same controls in a limited, scrollable space. Sizes affect the available height and, on wider screens, the number of columns occupied. Reordering changes reading order across screen sizes.

In Apps, open **Manage** to rename, duplicate, delete or inspect versions. A duplicate starts with a copy of current data and its own history. Restore a definition to change behaviour while keeping compatible values, records and added columns. Five earlier definitions are retained. **Undo edit** returns to the last definition once. Deleted apps retain their data until browser storage is cleared. Restoring one leaves its widget and weekly schedule off.

For new apps, Forma tracks changes to values and checkmarks between saves. An edit can update a default that nobody has changed, such as a daily goal. A counter changed back to its starting value still counts as changed. Older saves without this tracking retain their values. An edit that substitutes an incompatible new checklist for a populated list can be refused to keep the original items available.

## Connected conversation

Each request starts with the household catalogue, local time and up to six turns from the last five minutes. History lives in memory and clears on reload or provider change. A question or live action can inspect up to four apps. An inspection describes rendered controls and values, including form fields. It excludes hidden state and app definitions. A question cannot switch to a write after inspection.

An action uses up to 20 steps and 100 presses. Forma checks each control again as it goes, then asks for a short reply based on the resulting screen. Only then does it save the change once. A failed step or invalid confirmation discards the proposed changes. Creation and editing use the separate definition generator. Spoken edits require a tap before generation. Use the screen for resets, deletion and undo.

An answer typically takes two model calls, an action three and a new app two. The agent can read history that an app displays. There is no separate event log.

## Offline shortcuts

Try these with a tool named Points.

- "Open Points" or "Go home"
- "Pin this to Home" while Points is open
- "Make the Points widget large" or "Move the Points widget first"
- "Undo the last edit" while Points is open
- "Show Points every Friday at 5pm" or "Cancel the schedule for Points"

These are local typed English commands. Use a name or refer to the open app with "this". A duplicate name requires choosing an app in Apps or renaming one. Use **Manage** for deletion. Say "widget" when moving or resizing from inside an app. A short reply like "5pm" does not carry over a prior request. Repeat the full command with the time.

### Using a saved tool

- Tap Sarah's +1, then type "Give Sarah five points". The score goes from 1 to 6. Then "Give everyone else two" adds two to each other player. Ask "Who's winning?" for the leaders and margin or "What's the score?" for the values.
- For a counter with a glasses value, try "Add two glasses" and "How many glasses?"
- On a text checklist, try "Check off shoes", "What's left?" and "Uncheck shoes". Checking an already checked row leaves it checked. Duplicate items need a tap.

These requests work locally. Open an app to limit the search to it. From Home, Forma searches saved apps, including unpinned ones. If multiple tools match, open one and repeat the request. For numbers you can also name the app, as in "Give Sarah five points in Game night". An action uses the same runtime controls as touch and keeps the revision. A question reads the current values without saving. **Undo edit** only reverses definition changes.

Number changes need visible buttons that perform one fixed whole-number increment or decrement. A request can change values by up to 1,000 each in at most 100 presses in total. If the controls disappear partway through, nothing is saved. Comparisons assume higher values lead. They cannot infer arbitrary game rules. Checklist commands use visible text items in repeated rows. These are limited English phrases. Unsupported offline requests are never queued for generation.

#### Everyone else

"Everyone else", "everybody else", "everything else", "the others" and "the rest" work with give, add, award, take and subtract, as in "Add one to everything else" or "Take 2 points from the others". They need a value changed by name earlier in the same conversation. Forma leaves that value out and changes the rest of its comparable group. The group is the largest set of readable numbers whose definition offers the same fixed buttons. A goal with its own +10 button is not a player. If two sets are equally large, Forma says it can't tell who everyone else is.

The remembered value exists only in the open page's memory. It records the app, its revision and definition, the screen it was named on and the group at that time. Forma checks all of them before acting. Any of these forget it:

- reloading the page
- a request that fails, is refused or asks which one you meant
- a checklist change or any other command, including pin, open, go home, undo and app management
- focusing another window or the wallpaper, or choosing New app
- a request sent to the provider, including an edit
- an answered question about a different app
- a successful "everyone else" change, so repeat a named change before using it again

An answered question about the same app keeps it. A tap also keeps it, because a tap cannot change the definition. If anything has changed, Forma asks you to name someone first. Nothing changes and nothing reaches the provider. If the remembered value has no comparable neighbours, as with a single counter, Forma says there is no one else to change.

Every recognised group request is answered locally and never reaches the provider, so a failed change cannot become an edit. "Everyone" or "each player" without "else" changes nothing. A unit other than points, as in "Give everyone else three lives", a missing amount, as in "Give everyone else some lives", and an app name that matches nothing are refused. Requests that name a control, such as "Give each player a reset button" or "Add two buttons", still go to the provider as edits.

Forma plans every member's presses before pressing anything. Each member needs a visible button that can make the change. It then presses each button on a copy, finding it on screen again before every press. The library is saved once, only if every member completed. If one press hides another member's button, nothing is saved.

#### Reading after buttons hide

Questions read a number on screen if a visible button changes it or a definition button for it is hidden by a condition. A generated game that hides its buttons at the end can still answer "What's the score?" and "Who's winning?" after reload. A number only counts as on screen when a visible text shows its own value. Using it in a condition or a calculation does not count. Hidden numbers, and numbers with no fixed buttons such as a goal, stay private. Actions still need the button on screen now. "Give Sarah one point" after the game ends replies that there is no button.

## Time and storage

An app's interval actions run while its full view or widget is on screen in a visible browser tab. Hiding the page skips ticks. Leaving the visible set or reloading restarts the interval on return. Generation and errors pause timers. Weekly openings use the device's local weekday and minute. Each app can have one weekly opening. Matching the minute records the date and opens the app in one save, preventing another opening on reload in that minute. There is no background service, notification or catch-up.

The first successful library write creates `forma.library.v1`. Until then, Forma reads the old `forma.prototype.v1` save if present. It leaves that original untouched. The library is one local storage value per browser profile and origin. A failed write leaves the previous snapshot in place. Unreadable saves block changes. Reload a stale tab before entering more data. The snapshot check catches outdated writes but cannot make simultaneous writes across tabs transactional. Use one tab for active changes. Clearing browser storage removes the library. There is no account sync or external backup.

## North Star progress on 15 December 2026

The checkout passed formatting, lint, 300 Vitest tests, type checking, the production build and 35 Playwright tests. All evidence below uses fixture responses for creation and edits. No live model request was made for this work.

- **Game night.** A browser test created a four-player scoreboard for Daniel, Sarah, Josh and Emily with a first-to-100 rule and pinned it. After a tap on Sarah's +1 and "Give Sarah five points", "Give everyone else two" left Sarah at 6 and the others at 2. "Who's winning?" answered that Sarah leads by four and left the save byte-identical. The inspector showed revision 1, and the widget showed the same scores. After going Home and reopening, "Give everyone else two" changed nothing and asked for a name. A win-by-ten edit kept the scores. Play continued at 100 to 95 and finished at 105 to 95, which hid every button. After reload, "What's the score?" listed all four scores and "Who's winning?" gave a ten-point lead. Neither question changed the save. Only creation and the edit reached the fixture provider.
- **Pantry.** A browser test used a pantry with milk, eggs and rolls counters and a "Shopping done" checkbox that hides the buttons. "Add 2 to milk" then "Add one to everything else" changed eggs and rolls once. After checking the box and reloading, "How many eggs?" answered 7. A budget field with no displayed value stayed private, and "Take one from eggs" was refused. The packing list test continues to cover checklists.
- **Regression tests.** Resolver tests ran the same scenarios against real storage. Before the change, 16 of the 32 new cases failed. "Everyone else" was refused, and finished games had no readable scores. The new browser tests also failed: "Give everyone else two" replied "I can only change one value at a time for now." Other cases cover a stale context after an edit, deletion, a failed, ambiguous or unsupported request, a new screen and equally large groups. They also cover the press limit across a group and a member without a matching button. If one member's press hides another member's button, no value or saved byte changes. A failed save keeps the old data and forgets the target. A review follow-up added 13 failing cases, all fixed: group requests with another unit, no amount, a missing app or no "else" had reached the provider, "everyone else" after a single counter replied "undefined: +2 each", and an answer about another app kept the target. A browser test confirms such requests make no provider call and leave the scores and revision unchanged. A changed definition at the same revision was already refused and is now tested.
- **Remaining gaps.** There is no automatic leaderboard across games or reliable interpretation of lower-is-better games. Group changes are limited to the largest comparable set in one app. Browser reload does not establish device restart behaviour. Speech, physical Android testing and household trials remain future work.

## North Star progress on 14 December 2026

The combined checkout passed formatting, lint, 249 Vitest tests, type checking, the production build and 32 Playwright tests. Browser checks used isolated Chromium storage on port 5193. The conversational scenarios substituted the generation response and exercised the real renderer, operations and storage.

- **Game night.** After a tap and a typed five-point award, Sarah had 6 on screen and on Home. Reload showed revision 1. A separate test checked a tie and a four-point lead without changing the save. With a generated win-by-ten edit, play continued at 100 to 95 and stopped at 105 to 95. Reload retained the winner. Only creation and the edit contacted the fixture provider.
- **Other tools.** A packing list kept touch and typed selections through reload. Asking what remained listed the unchecked item. The 1024 x 600 test changed a pinned counter by touch and text with its value, controls, reply and prompt in view. At 320 x 640 a long checklist kept its progress and expand control accessible.
- **Remaining gaps.** At this point there was no remembered target for "everyone else", and hiding all score buttons at game end removed those values from local comparisons. The 15 December update addresses both.

See [generation trials](generation-quality.md) for the separate local model results. The final trials took 5.61 to 9.71 seconds and missed the five-second goal. A fixture passing the win-by-ten scenario does not establish that a model will generate that rule consistently.

## Earlier library verification on 14 December 2026

The initial library check passed formatting, lint, 173 Vitest tests, type checking and production build. All 22 Playwright tests passed.

Three independent Chromium reviews used synthetic provider responses in isolated contexts. They covered Phase 1 checkmarks and records, multiple apps, stale tabs, storage failures, rollback and restore, Home controls at 320, 375, 768 and 1280 pixels, focus mode, conversational editing, ambiguous times and weekly opening and cancellation. A review found the prompt overlapping launchers. A regression test reproduced it and passed after separating the scrolling area from the prompt. Follow-up screenshots at 320 and 768 pixels showed the launcher labels above the input.

One separate live Ollama gpt-oss:20b request created a lap counter in 28.637 seconds as reported by the generator. After adding one lap and pinning the app, the widget showed 1 on reload. This single trial gives no reliability estimate. No live ChatGPT or OpenAI API requests were tested.
