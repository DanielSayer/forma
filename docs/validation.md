# Validation plan

The order below reflects the initial development priorities. The [first browser run](#first-browser-run) establishes feasibility for one workflow. Reliability across unfamiliar requests remains open.

## 1. Can the runtime support useful tools?

Start with a single application in a desktop browser and typed requests standing in for speech. Generate the interface and behaviour together from primitives. Use the [product examples](product.md) to test creation, everyday actions, changes to behaviour and recovery after a restart. Check that failed edits leave the last working version and its data intact.

Try unrelated requests without adding templates or prompt-specific branches. Inspect the definition, live state and inference measurements. Defer the launcher home screen, Android, speech, external tools and arbitrary code execution.

## 2. Can a model create them quickly and reliably?

See the [development failure follow-up](generation-quality.md), [17 December OpenAI API and rendered conversation baseline](phase-3-1.md), [evaluation suite](evaluation.md) and [earlier local measurements](phase-1.md).

Target **under five seconds for a simple application at 30 output tokens per second**, ideally in one inference. At that rate, 150 output tokens consume the full five seconds just generating text. The practical budget is smaller once request latency, reasoning, validation and rendering are included.

Measure from request submission to the first usable screen. Once voice is available, also measure from the end of speech. Record the model, prompt, output tokens, time to first token, total latency and retries.

Keep a set of unfamiliar requests separate from the examples used to design the runtime. Track whether the first response validates, whether the resulting behaviour matches the request and which requests need custom code. A valid definition can still produce the wrong behaviour.

## 3. Will inexpensive Android hardware work?

### First launcher run on 15 December 2026

The [debug APK](android.md) ran on the Android 14 Forma_Tablet emulator at 1280 × 800 with two virtual cores, 3 GB RAM and WebView 113. The desktop ran Ollama with `gpt-oss:20b` on an RTX 3060 Ti with CPU offload. The bridge used IPv4 loopback on port 5173.

1. Create a Water counter with a glasses count and Drink button. The first cold request took 44.1 seconds. Tap Drink, pin the app and ask for a Reset button. The warm edit took 8.3 seconds and retained the count of one. These are single server timings. Cold creation missed the five-second target.
2. Remove the port forward. Android Back returned to Forma Home. Tap Drink on the widget and relaunch Forma. The widget still showed two and both buttons. In Water, “Add two glasses” raised the count to four. “How many glasses?” returned four without changing it.
3. Choose Forma under Android Settings → Apps → Default apps → Home app. Android Home returned to the pinned widget from both Water and Settings. The system bars left the controls visible. A new checklist request with the bridge disconnected explained the connection requirement and kept Water intact.

Test app relaunch before making Forma the default. Once selected, Android can bring Home straight back to the foreground, so automation may report that the app never closed. A device reboot remains unverified.

### Remaining hardware checks

- Verify default Home selection, reboot behaviour, returning from another app and switching back to the original launcher.
- Test offline speech recognition at different distances, in background noise and during speaker playback.
- Check microphone access after screen and app lifecycle changes. Measure power use and heat during extended listening.
- Record the device, Android version and speech model so results can be compared.

## 4. Can users bring a ChatGPT subscription?

Verify official authentication and eligible inference on the intended device and distribution model. Test a real generation request, usage limits and revocation. Decide how account permissions should work on a shared device. Keep provider choice independent of the runtime.

The browser prototype includes a local OAuth callback test with a signed fixture and simulated token, key and model endpoints. Restart tests exercise encrypted storage, concurrent refresh, token rotation, temporary outages and revocation using fixture credentials. The Responses tests simulate upstream events. Live account eligibility, structured output acceptance and generation speed remain unverified. For a first run, connect a plan, generate a list, add an entry, request a count and check the entry survives. Record model, latency, tokens and any rejected definitions. Restart Vite on the same host and port, reopen Forma in the same browser profile and verify the selected model can generate an edit without another sign-in. Disconnect and verify that new plan requests require sign-in while existing controls still work.

## 5. Which integrations add value?

First check whether people return to the tools they created and modify them over time. Use those observations to choose the first external integration. Home Assistant is a candidate if recurring requests involve connected devices.

## First browser run

On 12 December 2026, the `prototype/composition` branch used local Ollama with `gpt-oss:20b`, a 4096-token context and low reasoning effort on a Windows PC with an RTX 3060 Ti. Ollama split execution across CPU and GPU. Times measure the server request to Ollama, excluding browser rendering.

1. Asked for a packing list with a text input and per-item removal. The warm model took 6.67 seconds with 528 input and 144 output tokens.
2. Added “Socks” and reloaded. The item survived.
3. Asked “Show how many items are on the list.” The warm model took 7.14 seconds with 657 input and 156 output tokens. The item survived and the total was one.
4. Removed the item. The total changed to zero locally.

The five-second goal remains unmet. An earlier cold water tracker request took 109 seconds including startup. The warm result followed several iterations on the prompt and parser. It is not a first-attempt success rate. Earlier generations included ambiguous grouping, wrapped input bindings and a reference to an undefined field. The runtime accepts equivalent tuple groupings and rejects unknown fields. A failed edit left the previous app and item intact.

Next, freeze the instructions and evaluate unfamiliar requests across repeated runs. Measure time to usable controls and compare full-definition edits with smaller patches.
