# Forma

Forma is the working name for a voice-first Android launcher. The project is at the scaffolding stage. The browser shell currently displays only the project name.

The goal is to turn an ordinary Android tablet or phone into a home screen people can change by talking to it. They can describe a tool they need, use it by voice or touch, and change how it works later without losing their data.

## Development

Use Node.js 26 and pnpm 11.21.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Run `pnpm check` for formatting, linting, unit tests and a type-checked production build. Vitest accepts an empty suite until the first unit tests are added. Run `pnpm format` to apply formatting.

For the browser smoke test, install Chromium once with `pnpm --filter @forma/web exec playwright install chromium`, then run `pnpm test:e2e`.

## Workspace

- `apps/web` contains the React and Vite shell, Tailwind styles and Playwright smoke test.
- `packages/runtime` reserves the platform-independent application definitions, validation and execution layer.
- `packages/platform` reserves interfaces for storage, speech, AI and device capabilities.

Both packages start with empty exports. Keep native dependencies outside the runtime. Capacitor and the Android project will follow the browser prototype.

## Project notes

- [Product goals](docs/product.md) covers who the launcher is for and what makes it useful.
- [Technical direction](docs/architecture.md) records the agreed stack, runtime and platform boundaries.
- [Validation plan](docs/validation.md) lists the questions to answer first and what evidence to collect.

Keep these pages current as decisions change. Link future experiments from the relevant question in the validation plan, including the date, setup, results and remaining uncertainty.
