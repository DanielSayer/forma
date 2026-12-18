# Working on Forma

These guidelines apply across the repository. Read the [Forma North Star](docs/north-star.md) before product work. Identify the user request this change completes and verify the observable result.

## Commits

- Use Conventional Commits. Write `type(scope): summary` or `type: summary` when the scope adds little.
- The entire commit message must be one line. No body, footers or trailers.
- Keep each commit focused on one change. Use a short, imperative summary such as `fix(runtime): preserve scores when game rules change`.

## Tests

- Every new or changed behaviour needs tests. For a bug fix, reproduce the failure with a regression test and verify it passes after the fix.
- Identify the failure each test would catch. Assert observable outcomes through a public interface or the UI. A refactor that preserves behaviour should leave the test passing.
- Use Vitest for logic and integration tests. Use Android instrumentation and the installed launcher on an Android emulator for UI, navigation and restart checks. The desktop browser prototype has been retired.
- In integration tests, run the real components whose interaction you want to verify. Substitute only boundaries that need isolation, such as a remote AI provider. If the test mostly checks calls between mocks, rethink what it proves.
- For example, to test persistence, record a score, change the winning rule, reload and verify the score and new rule both survive. Checking that a mocked save function ran would miss data loss.
- Skip tests that exist only to increase coverage. Prefer a small set of meaningful cases covering normal use, important edge cases and failures.
- Run `pnpm check` before handing off code changes. Run `pnpm test:e2e` on the target Android emulator for launcher changes. Report any checks you couldn't run.

## File size and complexity

- Give each file a clear responsibility. Around 300 lines is a prompt to review its structure, not a hard limit. Keep related code together when splitting it would make the flow harder to follow.
- Split earlier when unrelated concerns change independently. For example, keep application validation separate from React rendering.
- Prefer straightforward control flow. Use early returns to reduce nesting and extract named functions when they clarify a decision or isolate a side effect.
- Avoid abstractions that only move complexity elsewhere. A reader should be able to follow the common path without jumping through layers of wrappers.

## Comments

- Write code that explains itself through names, types and structure. Remove comments that paraphrase the code.
- Comment sparingly to preserve reasoning a reader cannot infer, such as why operations must occur in a particular order or which platform constraint requires a workaround.
- Keep comments close to the relevant code. Update or remove them when the reasoning changes. Put longer design discussions in `docs/`.
