import { flushSync } from "react-dom";
import { useEffect, useEffectEvent } from "react";
import { run, type App } from "@forma/runtime";

export function useSchedules(app: App | null, paused: boolean, update: (next: () => App) => void) {
  const schedules = app?.definition.schedules;
  const timing = schedules?.map((s) => s.everySeconds).join(",");
  const tick = useEffectEvent((elapsed: number) => {
    if (!app || !schedules || paused || document.hidden) return;
    const due = schedules.filter((s) => elapsed % s.everySeconds === 0);
    if (!due.length) return;
    const actions = due.flatMap((s) => s.actions);
    // Commit before another timer can read the previous storage snapshot.
    flushSync(() => update(() => run(app, actions)));
  });

  // Input changes rebuild the definition. Restart only when the cadence changes.
  useEffect(() => {
    if (!timing || paused) return;
    let elapsed = 0;
    const timer = window.setInterval(() => tick(++elapsed), 1000);
    return () => window.clearInterval(timer);
  }, [timing, paused]);
}
