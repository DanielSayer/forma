# Technical direction

These decisions guide the browser prototype and the eventual Android launcher.

## Platform

Develop the runtime and interface in a desktop browser first. Package the React frontend with Capacitor and use Kotlin for Android-specific capabilities. The APK should be selectable as the default Home app without rooting or flashing the device. Dedicated kiosk mode is a later option.

Keep storage, speech recognition, speech synthesis, device behaviour and AI providers behind interfaces. Browser development should be possible without an Android device. A bespoke runtime owns application behaviour. Home Assistant can supply optional capabilities later.

## Application lifecycle

1. **Create.** The model returns a compact declarative definition. Validate it before rendering it with prebuilt components. Aim for a single inference.
2. **Use.** The runtime handles data, expressions, actions, events and automations. Resolve routine voice and touch actions locally wherever possible.
3. **Edit.** Apply a small change using JSON Patch or an equivalent mechanism. Validate the resulting definition before replacing the working version.
4. **Resume.** Persist the definition and user data independently so a restart or presentation change preserves existing records. Changes that affect stored data need a migration strategy.

## Composition first

The model builds each application from general-purpose primitives. There is no catalogue of application types or templates. A scoreboard is a composition of labels, numbers and actions. Only the generated definition knows the rules of the game.

When a request fails, identify a missing capability that would help multiple unrelated applications. For example, a timer could use an interval event and a time expression. Keep generated code execution out of the prototype. Any future sandbox requires a separate design.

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
