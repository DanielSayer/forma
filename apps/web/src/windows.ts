/** Where an open app window sits on the desktop. Later frames draw above earlier ones. */
export type Frame = { id: string; x: number; y: number; w: number; max: boolean };
export type Area = { w: number; h: number };

const key = "forma.windows";
const step = 28;
const margin = 12;
// Leaves room under the assistant for one reply, so it rarely covers a new window's title.
const top = 72;

export function loadFrames(): Frame[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter(
      (f): f is Frame =>
        typeof f?.id === "string" &&
        [f.x, f.y, f.w].every(Number.isFinite) &&
        typeof f.max === "boolean",
    );
  } catch {
    return [];
  }
}

export function saveFrames(frames: Frame[]) {
  try {
    localStorage.setItem(key, JSON.stringify(frames));
  } catch {
    // Window positions are a convenience. Losing them must not block the app.
  }
}

export function defaultWidth(area: Area) {
  return Math.max(280, Math.min(640, area.w - 2 * margin));
}

/** Raises a window, opening it cascaded from the last one if needed. */
export function raise(frames: Frame[], id: string, area: Area): Frame[] {
  const existing = frames.find((f) => f.id === id);
  if (existing) return [...frames.filter((f) => f !== existing), existing];
  const w = defaultWidth(area);
  const offset = (frames.length % 6) * step;
  const x = Math.max(0, Math.round((area.w - w) / 2) + offset);
  return [...frames, place({ id, x, y: top + offset, w, max: false }, area)];
}

export function close(frames: Frame[], id: string): Frame[] {
  return frames.filter((f) => f.id !== id);
}

export function move(frames: Frame[], id: string, x: number, y: number, area: Area): Frame[] {
  return frames.map((f) => (f.id === id ? place({ ...f, x, y }, area) : f));
}

export function toggleMax(frames: Frame[], id: string): Frame[] {
  return frames.map((f) => (f.id === id ? { ...f, max: !f.max } : f));
}

/** Keeps at least a grabbable strip of the window inside the desktop. */
export function place(frame: Frame, area: Area): Frame {
  const w = Math.min(frame.w, Math.max(280, area.w));
  return {
    ...frame,
    w,
    x: Math.round(clamp(frame.x, Math.min(0, area.w - w), Math.max(0, area.w - w))),
    y: Math.round(clamp(frame.y, 0, Math.max(0, area.h - 64))),
  };
}

/** Drops windows for apps that no longer exist and opens the active app if it has none. */
export function sync(frames: Frame[], live: Set<string>, active: string | null, area: Area) {
  const kept = frames.filter((f) => live.has(f.id));
  if (active && live.has(active) && kept.at(-1)?.id !== active) return raise(kept, active, area);
  return kept.length === frames.length ? frames : kept;
}

function clamp(n: number, min: number, max: number) {
  return Math.min(Math.max(n, min), max);
}
