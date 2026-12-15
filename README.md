# Forma

Forma is a browser prototype for a voice-first Android launcher. Describe a tool in text and the selected model composes an interactive app from general-purpose primitives. The example prompts only fill the text box. There are no predefined applications.

The goal is to turn an ordinary Android tablet or phone into a home screen people can change by talking to it. They can describe a tool they need, use it by voice or touch, and change how it works later without losing their data.

Read the [Forma North Star](docs/north-star.md) for the product direction, acceptance scenarios and delivery priorities.

## Run the prototype

Use Node.js 26 and pnpm 11.21.0. Select the provider or model name in the header to open **AI settings**.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. Enter submits a request and Shift+Enter inserts a line break. Interact with the generated controls, then describe a change. **Inspector** shows live state, the accepted definition, raw model output, token counts and model request time. The first request may take over a minute to load the model.

Forma saves a personal library in this browser origin. **New app** returns to the creation prompt and keeps existing apps. **Home** shows launchers and live widgets. **Library** lets you search, rename, duplicate, recover deleted apps and restore earlier versions. **Undo edit** keeps data entered since the edit. See [Phase 2](docs/phase-2.md) for local commands and storage limits. Generation uses the local Vite development server and is unavailable in the static build. To run Forma as an Android Home app, see [Android launcher](docs/android.md).

### Providers

- **Local Ollama** is the default until you select a provider. The separately billed API must be selected explicitly. Start [Ollama](https://ollama.com/) with `gpt-oss:20b` installed, or set `FORMA_MODEL` to another installed model.
- **ChatGPT plan** opens [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source). Select **Continue with ChatGPT**, grant plan usage if eligible, return to Forma and choose a listed model. The prototype supports one account per local installation. After signing in, return to the same browser profile and URL to restore the connection and selected model across tabs and server restarts. A revoked or expired refresh token requires another sign-in.
- **OpenAI API** uses separate API billing. Put `OPENAI_API_KEY` in the ignored `apps/web/.env.local` and restart Vite. Set `FORMA_OPENAI_MODEL` there to override `gpt-5.4-mini`. Choose a model that supports structured outputs. Never prefix the key with `VITE_`.

Both OpenAI options send the prompt and, for edits, the current app definition to OpenAI. Definitions can include personal information and initial values. Live state is kept separately. Forma never switches to a paid API request on failure. The browser remembers a private Forma session handle. Anyone using that browser profile can use the connected plan.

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
