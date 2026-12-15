import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { Maximize2, Minimize2, Pin, PinOff, Undo2, X } from "lucide-react";
import type { App } from "@forma/runtime";
import { Button } from "./ui/button";
import { Preview } from "./Preview";
import type { Entry } from "./library";
import type { Area, Frame } from "./windows";

const interactive = "button, input, select, textarea, a, label, summary";

/** One app floating over the desktop. Drag its title to move it. */
export function AppWindow({
  entry,
  frame,
  layer,
  area,
  focused,
  busy,
  pinned,
  inspector,
  update,
  onFocus,
  onMove,
  onMax,
  onClose,
  onPin,
  onUndo,
}: {
  entry: Entry;
  frame: Frame;
  layer: number;
  area: Area;
  focused: boolean;
  busy: boolean;
  pinned: boolean;
  inspector?: ReactNode;
  update: (next: () => App) => void;
  onFocus: () => void;
  onMove: (x: number, y: number) => void;
  onMax: () => void;
  onClose: () => void;
  onPin: () => void;
  onUndo: () => void;
}) {
  const [drag, setDrag] = useState<{ x: number; y: number }>();
  const start = useRef<{ px: number; py: number; x: number; y: number }>(undefined);
  // State can lag behind fast pointer events, so the drop position comes from this ref.
  const latest = useRef<{ x: number; y: number }>(undefined);
  // Narrow screens have no room to arrange windows, so each one fills the desktop.
  const max = frame.max || area.w < 640;
  const x = drag?.x ?? frame.x;
  const y = drag?.y ?? frame.y;
  const style: CSSProperties = max
    ? { zIndex: layer }
    : { zIndex: layer, left: x, top: y, width: frame.w, maxHeight: Math.max(160, area.h - y - 8) };

  function down(e: PointerEvent<HTMLElement>) {
    if (!focused) onFocus();
    const target = e.target as Element;
    if (max || e.button !== 0 || !target.closest(".app-header") || target.closest(interactive))
      return;
    start.current = { px: e.clientX, py: e.clientY, x: frame.x, y: frame.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function drift(e: PointerEvent<HTMLElement>) {
    const from = start.current;
    if (!from) return;
    latest.current = { x: from.x + e.clientX - from.px, y: from.y + e.clientY - from.py };
    setDrag(latest.current);
  }
  function up() {
    if (latest.current) onMove(latest.current.x, latest.current.y);
    start.current = undefined;
    latest.current = undefined;
    setDrag(undefined);
  }

  return (
    <section
      className="os-window"
      data-focused={focused}
      data-max={max}
      data-dragging={Boolean(drag)}
      style={style}
      aria-label={entry.name + " window"}
      onPointerDown={down}
      onPointerMove={drift}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <fieldset disabled={busy}>
        <Preview
          app={entry.app}
          title={entry.name}
          update={update}
          expand={
            <div className="window-buttons">
              {entry.previous && (
                <Button variant="ghost" size="icon" aria-label="Undo edit" onClick={onUndo}>
                  <Undo2 />
                </Button>
              )}
              {inspector}
              <Button
                variant="ghost"
                size="icon"
                aria-label={pinned ? "Unpin from Home" : "Pin to Home"}
                aria-pressed={pinned}
                onClick={onPin}
              >
                {pinned ? <PinOff /> : <Pin />}
              </Button>
              {area.w >= 640 && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={frame.max ? "Restore " + entry.name : "Maximise " + entry.name}
                  onClick={onMax}
                >
                  {frame.max ? <Minimize2 /> : <Maximize2 />}
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Close " + entry.name}
                onClick={onClose}
              >
                <X />
              </Button>
            </div>
          }
        />
      </fieldset>
    </section>
  );
}
