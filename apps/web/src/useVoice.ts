import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { useLayoutEffect, useRef, useState } from "react";
import { failure } from "./nativeAI";

type Phase = "listening" | "processing";
const plugin = registerPlugin<{
  listen(): Promise<{ text: string }>;
  cancel(): Promise<void>;
  speak(options: { text: string }): Promise<void>;
  addListener(
    event: "state",
    callback: (event: { state: Phase }) => void,
  ): Promise<PluginListenerHandle>;
}>("FormaVoice");

const available = Capacitor.isPluginAvailable("FormaVoice");
const labels = {
  starting: "Starting microphone…",
  listening: "Listening…",
  processing: "Processing…",
};

export function useVoice(scope: string | null, respond: (text: string) => void) {
  const [phase, setPhase] = useState<keyof typeof labels>();
  const [error, setError] = useState("");
  const current = useRef(respond);
  const turn = useRef(0);

  // Touch can change live data while Android is recognising the request.
  useLayoutEffect(() => {
    current.current = respond;
  });

  function cancel() {
    turn.current++;
    setPhase(undefined);
    setError("");
    if (available) void plugin.cancel().catch(() => {});
  }

  useLayoutEffect(() => {
    if (!phase) return;
    const timeout = window.setTimeout(() => {
      cancel();
      setError("Speech recognition timed out. Tap the microphone to try again.");
    }, 30000);
    return () => window.clearTimeout(timeout);
  }, [phase]);

  useLayoutEffect(() => {
    if (!available) return;
    const listener = plugin.addListener("state", ({ state }) => {
      setPhase((active) => active && state);
    });
    function hide() {
      if (document.hidden) cancel();
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      void listener.then((handle) => handle.remove());
      cancel();
    };
  }, []);

  useLayoutEffect(() => {
    if (phase) cancel();
  }, [scope]);

  async function speak(text: string) {
    if (document.hidden) return;
    const id = turn.current;
    try {
      await plugin.speak({ text });
    } catch (e) {
      if (id === turn.current) setError(failure(e, "I couldn't read that aloud."));
    }
  }

  async function start() {
    const id = ++turn.current;
    setError("");
    setPhase("starting");
    try {
      const { text } = await plugin.listen();
      if (id !== turn.current) return;
      setPhase(undefined);
      current.current(text);
    } catch (e) {
      if (id !== turn.current) return;
      setPhase(undefined);
      setError(failure(e, "Voice unavailable. Try again."));
    }
  }

  return { available, status: phase && labels[phase], error, start, cancel, speak };
}
