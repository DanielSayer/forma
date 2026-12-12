# Technical direction

These are design decisions for future work. No implementation or provider integration has been verified.

## Platform

Develop the runtime and interface in a desktop browser first. Package the React frontend with Capacitor and use Kotlin for Android-specific capabilities. The APK should be selectable as the default Home app without rooting or flashing the device. Dedicated kiosk mode is a later option.

Keep storage, speech recognition, speech synthesis, device behaviour and AI providers behind interfaces. Browser development should be possible without an Android device. A bespoke runtime owns application behaviour. Home Assistant can supply optional capabilities later.

## Application lifecycle

1. **Create.** The model returns a compact declarative definition. Validate it before rendering it with prebuilt components. Aim for a single inference.
2. **Use.** The runtime handles data, expressions, actions, events and automations. Resolve routine voice and touch actions locally wherever possible.
3. **Edit.** Apply a small change using JSON Patch or an equivalent mechanism. Validate the resulting definition before replacing the working version.
4. **Resume.** Persist the definition and user data independently so a restart or presentation change preserves existing records. Changes that affect stored data need a migration strategy.

## Generation tiers

| Tier | Intended use |
| --- | --- |
| Configurable templates | Familiar tools with a few parameters, such as a scoreboard |
| Composable applications | New combinations of views, data models, expressions, actions, events and integrations |
| Sandboxed custom code | Future option for behaviour the declarative runtime cannot express |

The exact definition format, supported primitives, permission model and sandbox design remain open.

## Agreed stack

| Area | Direction |
| --- | --- |
| Frontend | React, TypeScript, Vite |
| Styling and interaction | Tailwind CSS, Motion, Lucide |
| State and validation | Zustand, Zod |
| Native platform | Capacitor, Kotlin |
| Persistence | SQLite |
| Offline speech recognition | sherpa-onnx |
| Speech synthesis | Android TTS initially |
| AI | Provider abstraction, prioritising official ChatGPT subscription access if eligible |
| Tooling | pnpm workspaces, Oxlint, Oxfmt |
| Testing | Vitest, Playwright |
