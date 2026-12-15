# Forma

Forma is an Android launcher with a browser prototype. Describe a tool in text and the selected model composes an interactive app from general-purpose primitives. The example prompts only fill the text box. There are no predefined applications.

The goal is to turn an ordinary Android tablet or phone into a home screen people can change by talking to it. They can describe a tool they need, use it by voice or touch, and change how it works later without losing their data.

Read the [Forma North Star](docs/north-star.md) for the product direction, acceptance scenarios and delivery priorities.

## Run on Android

[Build and install the launcher](docs/android.md), then open **AI settings** on the tablet. Forma sends generation requests directly to OpenAI over HTTPS. The tablet has its own credentials and library. It can use saved tools without a network connection.

## Run in a browser

Use Node.js 26 and pnpm 11.21.0. Select the provider or model name in the header to open **AI settings**.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. Forma looks like a small OS: the assistant sits at the top, apps open as floating windows over Home, and the status bar holds the time and **Settings**. Enter submits a request and Shift+Enter inserts a line break. The connected agent can use any saved app. A focused window gives context for references such as "this". Try asking about a closed tracker while another app is open. Turn on **Developer mode** in Settings to show an **Inspector** in each window with live state, the accepted definition, raw model output, token counts and model request time.

Forma saves a personal library in this browser origin. Drag a window by its title, maximise or close it. Home shows a clock and pinned widgets. **Apps**, or a swipe up from the dock, lists every app, with **Manage** to pin, rename, duplicate, delete or restore earlier versions. **New app** releases the focused window and focuses the prompt. **Undo edit** keeps data entered since the edit. If a request needs AI before an account is connected, the assistant offers sign-in and runs the request once it completes. See [Phase 2](docs/phase-2.md) for local commands and storage limits. Browser generation requires the local Vite development server and is unavailable on a static website.

### Browser providers

- **ChatGPT plan** opens [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source). Select **Continue with ChatGPT**, grant plan usage if eligible, return to Forma and choose a listed model. The prototype supports one account per local installation. After signing in, return to the same browser profile and URL to restore the connection and selected model across tabs and server restarts. A revoked or expired refresh token requires another sign-in.
- **OpenAI API** is the default unless this browser has a saved ChatGPT session. It uses separate API billing. Put `OPENAI_API_KEY` in the ignored `apps/web/.env.local` and restart Vite. Set `FORMA_OPENAI_MODEL` there to override `gpt-6-luna`. Choose a model that supports structured outputs. Never prefix the key with `VITE_`.

Both OpenAI options send requests, recent conversation, local time and the saved app catalogue to OpenAI. The agent can inspect selected apps' displayed controls and values, including form fields. Edits also send the target app definition. These may contain personal information. Forma never switches to a paid API request on failure, and the server refuses requests that name no provider. The browser remembers a private Forma session handle. Anyone using that browser profile can use the connected plan.

Forma stores the OAuth grant encrypted in `~/.forma/session.enc` with the key in the operating system keyring. Access and refresh tokens stay on the server. A working system keyring is required. **Disconnect** clears the session across tabs and attempts to revoke the renewable grant with OpenAI. If revocation fails, remove the connection in ChatGPT settings. The local registration file at `~/.forma/registration.json` stores the host ID, issued client ID and account subject. Use this single-user development server only on a trusted machine.

## Development

Run `pnpm check` for formatting, linting, unit tests and a type-checked production build. Run `pnpm format` to apply formatting.

For browser tests, install Chromium once with `pnpm --filter @forma/web exec playwright install chromium`, then run `pnpm test:e2e`. The automated suite runs without a model.

## Workspace

- `apps/web` contains the React preview, prompt interface, inspector, local generation endpoint and Playwright tests.
- `packages/runtime` validates definitions, evaluates expressions and executes actions independently of React.
- `packages/platform` reserves interfaces for storage, speech, AI and device capabilities.
- `apps/web/android` is the Capacitor Android project. It packages the same UI as a launcher.

Keep native dependencies outside the runtime.

## Project notes

- [Product goals](docs/product.md) covers who the launcher is for and what makes it useful.
- [Technical direction](docs/architecture.md) records the agreed stack, runtime and platform boundaries.
- [Generation evaluation](docs/evaluation.md) explains how to measure and compare generation runs.
- [Validation plan](docs/validation.md) lists the questions to answer first and what evidence to collect.

Keep these pages current as decisions change. Link future experiments from the relevant question in the validation plan, including the date, setup, results and remaining uncertainty.
