# Forma

Forma is a browser prototype for a voice-first Android launcher. Describe a tool in text and a local model composes an interactive app from general-purpose primitives. The example prompts only fill the text box. There are no predefined applications.

The goal is to turn an ordinary Android tablet or phone into a home screen people can change by talking to it. They can describe a tool they need, use it by voice or touch, and change how it works later without losing their data.

## Run the prototype

Use Node.js 26, pnpm 11.21.0 and a running local [Ollama](https://ollama.com/) installation. The default model is `gpt-oss:20b`. Check `ollama list` first. If missing, `ollama pull gpt-oss:20b` downloads roughly 13 GB. To try another installed chat model, set `FORMA_MODEL` in the shell before starting Vite.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite. Enter submits a request and Shift+Enter inserts a line break. Interact with the generated controls, then describe a change. **Inspector** shows live state, the accepted definition, raw model output, token counts and model request time. The first request may take over a minute to load the model.

One app is saved in local storage per browser origin. **New app** asks before deleting it. Generation uses the local Vite development server and is unavailable in the static build. No API key or ChatGPT sign-in is required.

## Development

Run `pnpm check` for formatting, linting, unit tests and a type-checked production build. Run `pnpm format` to apply formatting.

For browser tests, install Chromium once with `pnpm --filter @forma/web exec playwright install chromium`, then run `pnpm test:e2e`. The automated suite runs without a model.

## Workspace

- `apps/web` contains the React preview, prompt interface, inspector, local generation endpoint and Playwright tests.
- `packages/runtime` validates definitions, evaluates expressions and executes actions independently of React.
- `packages/platform` reserves interfaces for storage, speech, AI and device capabilities.

Keep native dependencies outside the runtime. Capacitor and the Android project will follow the browser prototype.

## Project notes

- [Product goals](docs/product.md) covers who the launcher is for and what makes it useful.
- [Technical direction](docs/architecture.md) records the agreed stack, runtime and platform boundaries.
- [Validation plan](docs/validation.md) lists the questions to answer first and what evidence to collect.

Keep these pages current as decisions change. Link future experiments from the relevant question in the validation plan, including the date, setup, results and remaining uncertainty.
