import { expect, test } from "vitest";
import { close, move, raise, sync } from "./windows";

const area = { w: 1000, h: 460 };

test("opening apps cascades new windows and raising one keeps its position", () => {
  let frames = raise([], "a", area);
  frames = raise(frames, "b", area);
  expect(frames.map((f) => f.id)).toEqual(["a", "b"]);
  expect(frames[1].x - frames[0].x).toBeGreaterThan(0);
  expect(frames[1].y).toBeGreaterThan(frames[0].y);

  const [a] = frames;
  frames = raise(frames, "a", area);
  expect(frames.map((f) => f.id)).toEqual(["b", "a"]);
  expect(frames[1]).toEqual(a);
  expect(close(frames, "a").map((f) => f.id)).toEqual(["b"]);
});

test("a window dragged off the desktop stays reachable", () => {
  const frames = move(raise([], "a", area), "a", 5000, -300, area);
  expect(frames[0].x + frames[0].w).toBeLessThanOrEqual(area.w);
  expect(frames[0].y).toBe(0);
  expect(move(frames, "a", 0, 5000, area)[0].y).toBeLessThanOrEqual(area.h - 64);
});

test("sync closes windows of deleted apps and opens the active app on top", () => {
  const frames = raise(raise([], "gone", area), "kept", area);
  const next = sync(frames, new Set(["kept", "new"]), "new", area);
  expect(next.map((f) => f.id)).toEqual(["kept", "new"]);
  expect(sync(next, new Set(["kept", "new"]), "new", area)).toBe(next);
  expect(sync(next, new Set(["kept", "new"]), null, area)).toBe(next);
});
