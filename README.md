# Forma

Forma is an Android launcher. Describe a tool in text and the selected model composes an interactive app from general-purpose primitives. The example prompts only fill the text box. There are no predefined applications.

The goal is to turn an ordinary Android tablet or phone into a home screen people can change by talking to it. They can describe a tool they need, use it by voice or touch, and change how it works later without losing their data.

Read the [Forma North Star](docs/north-star.md) for the product direction, acceptance scenarios and delivery priorities.

## Run on Android

[Build and install the launcher](docs/android.md), then open **AI settings** on the tablet. Forma sends generation requests directly to OpenAI over HTTPS. The tablet has its own credentials and library. It can use saved tools without a network connection.

## Development

Use Node.js 26, pnpm 11.21.0, an Android SDK and JDK 21 or newer. Set `ANDROID_HOME` and select the target emulator with `ANDROID_SERIAL` when multiple devices are attached.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test:e2e
```

The checks run formatting, lint, Vitest, the Android UI build and JVM tests. The device suite builds and installs the debug launcher and instrumentation APKs in place, then runs AndroidJUnitRunner. Open Forma on the emulator to try [connected readings](docs/data-sources.md).

## Workspace

- `apps/web` contains the bundled React launcher UI, provider schemas and headless evaluation utilities. Vite builds assets for Capacitor.
- `apps/web/android` contains the Android application, native integrations and device tests.
- `packages/runtime` validates definitions, evaluates expressions and executes actions independently of React.
- `packages/platform` reserves interfaces for storage, speech, AI and device capabilities.

Keep native dependencies outside the runtime.
