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

The Android bundle is built with `vite build --mode android`. Keep credentials out of the build, including all `VITE_` variables. Installing an update over the same signed app preserves its library. Uninstalling clears local data.

## Use it as Home

Install the APK and launch Forma from the app drawer as usual. To make it the Home app, press Home and choose Forma, or select it under **Settings > Apps > Default apps > Home app**. Pressing Home or Back inside an app returns to Forma Home. Back never leaves Forma. Choose another Home app in Settings to switch back.

Forma hides Android's status and navigation bars and draws its own status bar with connection, battery, time and Settings. Swipe in from an edge to show Android's bars briefly. Forma hides them again when it regains focus. It still pads its layout for display cutouts and any bars that remain. Capacitor pads the WebView itself before Chromium 140 and passes real insets to the page from 140 onwards.

## Create and edit on the tablet

Ask for something new on the tablet. If no account is connected, the assistant offers **Continue with ChatGPT** and runs the request once sign-in completes. To choose a provider or model, open **Settings** from the gear in the status bar. Set up access on the tablet even if you already connected Forma in a desktop browser. The computer can be switched off after installation.

- **ChatGPT plan** opens the tablet browser for [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source). Approve plan access if eligible, then return to Forma. The sign-in callback runs on the tablet itself.
- **OpenAI API** uses separate API billing. Only use a personal key on a device you control. Anyone who can use the launcher can spend against the connected account. [OpenAI advises against deploying API keys in mobile apps](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety). Never distribute an APK with a key or share a developer credential across installations.

The OpenAI API defaults to `gpt-6-luna`. To change it, edit **API model ID** and tap **Save model**. Choose a model that supports structured outputs. The override stays on this tablet across restarts. **Reset to gpt-6-luna** restores the default. ChatGPT plan model selection is separate.

Creation and editing need internet access. Forma sends the request and, for edits, the current app definition to OpenAI. Definitions can contain personal information. The runtime keeps live values separately. Saved tools, widgets, local commands and questions continue to work offline.

## Verify the installation

1. Stop Vite and remove any old port forwarding. Open the launcher and check an existing widget.
2. Connect an account on the tablet. Ask for a counter, tap its button and pin it to Home. Ask for an edit and check that the count survives.
3. Disconnect the account. Check that new generation requires setup and that the pinned counter still works.

## Not yet covered

Speech, reminders that fire while the screen is off, device restart and behaviour on inexpensive hardware still need testing on a device. Storage remains WebView `localStorage`.
