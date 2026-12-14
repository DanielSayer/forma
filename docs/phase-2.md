# Phase 2 personal library

## Everyday use

Describe a new tool on Home or in Library. In an open app, use the same input for actions, questions and edits. Choose **New app** or say "Create a new app for tasks" to start a separate tool. The existing model receives the prompt and, for edits, only the current definition. Generation still requires the development server and the selected provider. The [Phase 1 measurements](phase-1.md) describe its limitations.

Open an app and choose **Pin to Home**, or choose **Edit Home** to arrange widgets. Each app has at most one widget. The widget presents the same controls in a limited, scrollable space. Sizes affect the available height and, on wider screens, the number of columns occupied. Reordering changes reading order across screen sizes.

In Library, expand **Manage** to rename, duplicate, delete or inspect versions. A duplicate starts with a copy of current data and its own history. Restore a definition to change behaviour while keeping compatible values, records and added columns. Five earlier definitions are retained. **Undo edit** returns to the last definition once. Deleted apps retain their data until browser storage is cleared. Restoring one leaves its widget and weekly schedule off.

## Local conversation

Try these with a tool named Points.

- "Open Points" or "Go home"
- "Pin this to Home" while Points is open
- "Make the Points widget large" or "Move the Points widget first"
- "Undo the last edit" while Points is open
- "Show Points every Friday at 5pm" or "Cancel the schedule for Points"

These are local English commands. Use a name or refer to the open app with "this". A duplicate name requires choosing an app in Library or renaming one. Use **Manage** for deletion. Say "widget" when moving or resizing from inside an app. A short reply like "5pm" does not carry over a prior request. Repeat the full command with the time.

### Using a saved tool

- Tap Sarah's +1, then type "Give Sarah five points". The score goes from 1 to 6. Ask "Who's winning?" for the leaders and margin or "What's the score?" for the values.
- For a counter with a glasses value, try "Add two glasses" and "How many glasses?"
- On a text checklist, try "Check off shoes", "What's left?" and "Uncheck shoes". Checking an already checked row leaves it checked. Duplicate items need a tap.

These requests work locally. Open an app to limit the search to it. From Home, Forma searches saved apps, including unpinned ones. If multiple tools match, open one and repeat the request. For numbers you can also name the app, as in "Give Sarah five points in Game night". An action uses the same runtime controls as touch and keeps the revision. A question reads the current values without saving. **Undo edit** only reverses definition changes.

Number changes need visible buttons that perform one fixed whole-number increment or decrement. A request can change one top-level value by up to 1,000 in at most 100 presses. If the controls disappear partway through, nothing is saved. Comparisons assume higher values lead and use matching sets of controls. They cannot infer arbitrary game rules. Checklist commands use visible text items in repeated rows. These are limited English phrases. Unrecognised wording can still reach the selected provider as a creation or edit request.

## Time and storage

An app's interval actions run while its full view or widget is on screen in a visible browser tab. Hiding the page skips ticks. Leaving the visible set or reloading restarts the interval on return. Generation and errors pause timers. Weekly openings use the device's local weekday and minute. Each app can have one weekly opening. Matching the minute records the date and opens the app in one save, preventing another opening on reload in that minute. There is no background service, notification or catch-up.

The first successful library write creates `forma.library.v1`. Until then, Forma reads the old `forma.prototype.v1` save if present. It leaves that original untouched. The library is one local storage value per browser profile and origin. A failed write leaves the previous snapshot in place. Unreadable saves block changes. Reload a stale tab before entering more data. The snapshot check catches outdated writes but cannot make simultaneous writes across tabs transactional. Use one tab for active changes. Clearing browser storage removes the library. There is no account sync or external backup.

## North Star progress on 14 December 2026

The combined checkout passed formatting, lint, 249 Vitest tests, type checking, the production build and 32 Playwright tests. Browser checks used isolated Chromium storage on port 5193. The conversational scenarios substituted the generation response and exercised the real renderer, operations and storage.

- **Game night.** After a tap and a typed five-point award, Sarah had 6 on screen and on Home. Reload showed revision 1. A separate test checked a tie and a four-point lead without changing the save. With a generated win-by-ten edit, play continued at 100 to 95 and stopped at 105 to 95. Reload retained the winner. Only creation and the edit contacted the fixture provider.
- **Other tools.** A packing list kept touch and typed selections through reload. Asking what remained listed the unchecked item. The 1024 x 600 test changed a pinned counter by touch and text with its value, controls, reply and prompt in view. At 320 x 640 a long checklist kept its progress and expand control accessible.
- **Remaining gaps.** There is no remembered target for "everyone else", automatic leaderboard across games or reliable interpretation of lower-is-better games. Hiding all score buttons at game end also removes those values from local comparisons. Browser reload does not establish device restart behaviour. Speech, physical Android testing and household trials remain future work.

See [generation trials](generation-quality.md) for the separate local model results. The final trials took 5.61 to 9.71 seconds and missed the five-second goal. A fixture passing the win-by-ten scenario does not establish that a model will generate that rule consistently.

## Earlier library verification on 14 December 2026

The initial library check passed formatting, lint, 173 Vitest tests, type checking and production build. All 22 Playwright tests passed.

Three independent Chromium reviews used synthetic provider responses in isolated contexts. They covered Phase 1 checkmarks and records, multiple apps, stale tabs, storage failures, rollback and restore, Home controls at 320, 375, 768 and 1280 pixels, focus mode, conversational editing, ambiguous times and weekly opening and cancellation. A review found the prompt overlapping launchers. A regression test reproduced it and passed after separating the scrolling area from the prompt. Follow-up screenshots at 320 and 768 pixels showed the launcher labels above the input.

One separate live Ollama gpt-oss:20b request created a lap counter in 28.637 seconds as reported by the generator. After adding one lap and pinning the app, the widget showed 1 on reload. This single trial gives no reliability estimate. No live ChatGPT or OpenAI API requests were tested.
