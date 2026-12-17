import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { useLayoutEffect, useRef, useState } from "react";
import { failure } from "./nativeAI";

type Progress = { state: keyof typeof labels; text?: string; level?: number };
const plugin = registerPlugin<{
  listen(): Promise<{ text: string }>;
  cancel(): Promise<void>;
  speak(options: { text: string }): Promise<void>;
  addListener(event: "state", callback: (event: Progress) => void): Promise<PluginListenerHandle>;
}>("FormaVoice");

const available = Capacitor.isPluginAvailable("FormaVoice");
const labels = {
  starting: "Starting microphone…",
  listening: "Listening…",
  processing: "Processing…",
};

export function useVoice(scope: string | null, respond: (text: string) => void) {
  const [progress, setProgress] = useState<Progress>();
  const phase = progress?.state;
  const [error, setError] = useState("");
  const current = useRef(respond);
  const turn = useRef(0);

  // Touch can change live data while Android is recognising the request.
  useLayoutEffect(() => {
    current.current = respond;
  });

  function cancel() {
    turn.current++;
    setProgress(undefined);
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
    const listener = plugin.addListener("state", (event) => {
      setProgress((active) => active && { ...active, ...event });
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
    setProgress({ state: "starting" });
    try {
      const { text } = await plugin.listen();
      if (id !== turn.current) return;
      setProgress(undefined);
      current.current(text);
    } catch (e) {
      if (id !== turn.current) return;
      setProgress(undefined);
      setError(failure(e, "Voice unavailable. Try again."));
    }
  }

  return {
    available,
    preview: progress?.text,
    level: phase === "listening" ? progress?.level : undefined,
    status: phase && labels[phase],
    error,
    start,
    cancel,
    speak,
  };
}
