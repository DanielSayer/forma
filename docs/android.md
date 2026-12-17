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

## Use voice with saved apps

Tap the microphone at the top of Home or an open app. Allow microphone access the first time. Wait for **Listening…**, say one request in English and pause. Tap the square to cancel. Touch controls remain available. Tap the microphone again for a follow-up.

Voice and text use the same connected agent. Ask about a tool even when it is closed or another window is focused. You can log events, ask questions, create a separate app or pin one to Home. A spoken request to change an existing definition shows an **Update app** button for confirmation. A misheard action can still change a live value.

While listening, Forma shows the microphone level and provisional words when the recogniser supplies them. Only final words submit a request.

Android recognition prefers the on-device recogniser. If unavailable, Forma asks the system recogniser to prefer offline processing. That service may use the network. For disconnected use, install English recognition data and an offline text-to-speech voice for your device language. If speech output fails, check the on-screen result before repeating an action.

Forma reads replies using installed offline voices in the device language. If Android initially reports none, Forma checks again after one second. If a voice fails before playback starts, Forma tries the next voice and remembers one that works for the session. Once playback starts, Forma won't replay a partial reply.

## Create and edit on the tablet

Ask for something new on the tablet. If no account is connected, the assistant offers **Continue with ChatGPT** and runs the request once sign-in completes. To choose a provider or model, open **Settings** from the gear in the status bar. Set up access on the tablet even if you already connected Forma in a desktop browser. The computer can be switched off after installation.

- **ChatGPT plan** opens the tablet browser for [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source). Approve plan access if eligible, then return to Forma. The sign-in callback runs on the tablet itself.
- **OpenAI API** uses separate API billing. Only use a personal key on a device you control. Anyone who can use the launcher can spend against the connected account. [OpenAI advises against deploying API keys in mobile apps](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety). Never distribute an APK with a key or share a developer credential across installations.

The OpenAI API defaults to `gpt-6-luna`. To change it, edit **API model ID** and tap **Save model**. Choose a model that supports structured outputs. The override stays on this tablet across restarts. **Reset to gpt-6-luna** restores the default. ChatGPT plan model selection is separate.

The agent sends transcripts or typed requests, recent turns, local time, app names, identifiers, focus, widget and schedule metadata to OpenAI. It can inspect selected apps' displayed text, input values and controls. Editing also sends the selected definition. These may contain personal information. Saved tools and limited local shortcuts work offline.

## Verify the installation

1. Stop Vite and remove any old port forwarding. Open the launcher and check an existing widget.
2. Connect an account on the tablet. Ask for a counter, tap its button and pin it to Home. Ask for an edit and check that the count survives.
3. Disconnect the account. Check that new generation requires setup and that the pinned counter still works.
4. While connected, close an unpinned tracker, focus another app and ask for the tracker's current count. Check the answer and that focus stays put. Ask for a new tool and verify the original app keeps its data and revision.
5. Pin a four-player scoreboard and a shopping checklist. Disconnect the network. Tap Sarah's +1 once, then say “Give Sarah five points”, “Give everyone else two” and “Who's winning?” in separate turns. Check for 6, 2, 2 and 2, a spoken lead of four and the same definition revision.
6. Say “Check off milk” on Home, open the shopping list and ask “What's left?” Confirm the remaining items match the widget. Restart Android while offline and check the scores and checkmarks again.

## Check emulator audio

Start the Android Virtual Device with audio enabled before attaching a device panel. An emulator launched with `-no-audio` can report successful playback while sending nothing to the computer. If a running emulator goes silent, close it and start it again without loading a snapshot.

With the debug app and its instrumentation APK installed on a single emulator, run this from PowerShell to play “Voice check” twice.

```powershell
& "$env:ANDROID_HOME\platform-tools\adb.exe" shell am instrument -w -e playSpeech true -e class 'app.forma.launcher.voice.DeviceSpeechTest#offlineEngineCompletesTwoConsecutiveReplies' app.forma.launcher.test/androidx.test.runner.AndroidJUnitRunner
```

Listen for both replies and check the emulator in the host volume mixer. The test checks Android's completion callbacks. It cannot verify the host audio path.

## Not yet covered

Speech, reminders that fire while the screen is off, device restart and behaviour on inexpensive hardware still need testing on a device. Storage remains WebView `localStorage`.
