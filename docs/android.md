# Android launcher

The debug APK bundles the same React UI as the browser prototype and runs it in a Capacitor WebView. It never loads UI from a server.

- **App ID** `app.forma.launcher`
- **APK** `apps/web/android/app/build/outputs/apk/debug/app-debug.apk`

## Build

Install the Android SDK with JDK 21 or newer. Point `ANDROID_HOME` at the SDK, or add `sdk.dir` to the ignored `apps/web/android/local.properties`.

```sh
pnpm android:apk   # bundle the UI, sync it into android/ and build the debug APK
pnpm android:sync  # bundle and sync only, for example before opening Android Studio
```

The Android bundle is built with `vite build --mode android`. It contains no API keys. Vite only inlines `VITE_` variables and the build sets only the bridge address.

## Use it as Home

Install the APK and launch Forma from the app drawer as usual. To make it the Home app, press Home and choose Forma, or select it under **Settings > Apps > Default apps > Home app**. Pressing Home or Back inside an app returns to Forma Home. Back never leaves Forma. Choose another Home app in Settings to switch back.

Forma pads its layout for the status and navigation bars. Capacitor pads the WebView itself before Chromium 140 and passes real insets to the page from 140 onwards.

## Create and edit through the development bridge

Apps, widgets, touch controls, local actions and questions work offline from on-device storage. Creating or editing an app needs a model. The debug build sends those requests to the development server on your computer:

```sh
pnpm dev:bridge                       # Vite on port 5173 accepting the Android app
adb reverse tcp:5173 tcp:5173         # forward the device's localhost:5173 to it
```

Provider setup is the same as the browser prototype. `OPENAI_API_KEY` and ChatGPT tokens stay on the computer. ChatGPT plan sign-in from the device is untested.

Without the bridge, Forma explains that it can't reach it and keeps the existing apps usable.

### Safeguards

- The app always sends requests to `http://localhost:5173`. Only `adb reverse` connects that to your computer.
- Only debug builds permit plain HTTP, and only to `localhost` and `127.0.0.1` (`android/app/src/debug`). A release build has no cleartext exception.
- `pnpm dev` still rejects the app. `pnpm dev:bridge` additionally accepts requests from the WebView origin `http://localhost` with a loopback Host header. A page served from `http://localhost` without a port on your computer could also use it, so run the bridge only while testing.

## Not yet covered

Speech, reminders that fire while the screen is off, device restart and behaviour on inexpensive hardware still need testing on a device. Storage remains WebView `localStorage`.
