# Validation plan

All questions are open. The order below reflects the initial development priorities.

## 1. Can the runtime support useful tools?

Start with a single application in a desktop browser and typed requests standing in for speech. Generate the interface and behaviour together from primitives. Use the [product examples](product.md) to test creation, everyday actions, changes to behaviour and recovery after a restart. Check that failed edits leave the last working version and its data intact.

Try unrelated requests without adding templates or prompt-specific branches. Inspect the definition, live state and inference measurements. Defer the launcher home screen, Android, speech, external tools and arbitrary code execution.

## 2. Can a model create them quickly and reliably?

Target **under five seconds for a simple application at 30 output tokens per second**, ideally in one inference. At that rate, 150 output tokens consume the full five seconds just generating text. The practical budget is smaller once request latency, reasoning, validation and rendering are included.

Measure from request submission to the first usable screen. Once voice is available, also measure from the end of speech. Record the model, prompt, output tokens, time to first token, total latency and retries.

Keep a set of unfamiliar requests separate from the examples used to design the runtime. Track whether the first response validates, whether the resulting behaviour matches the request and which requests need custom code. A valid definition can still produce the wrong behaviour.

## 3. Will inexpensive Android hardware work?

- Verify default Home selection, reboot behaviour, returning from another app and switching back to the original launcher.
- Test offline speech recognition at different distances, in background noise and during speaker playback.
- Check microphone access after screen and app lifecycle changes. Measure power use and heat during extended listening.
- Record the device, Android version and speech model so results can be compared.

## 4. Can users bring a ChatGPT subscription?

Verify official authentication and eligible inference on the intended device and distribution model. Test a real generation request, usage limits and revocation. Decide how account permissions should work on a shared device. Keep provider choice independent of the runtime.

## 5. Which integrations add value?

First check whether people return to the tools they created and modify them over time. Use those observations to choose the first external integration. Home Assistant is a candidate if recurring requests involve connected devices.
