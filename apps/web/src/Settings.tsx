import { useState, type ReactNode } from "react";
import { Panel } from "./Panel";

const developerKey = "forma.developer";

export function useDeveloperMode() {
  const [on, setOn] = useState(() => localStorage.getItem(developerKey) === "true");
  function set(next: boolean) {
    if (next) localStorage.setItem(developerKey, "true");
    else localStorage.removeItem(developerKey);
    setOn(next);
  }
  return [on, set] as const;
}

export function Settings({
  trigger,
  provider,
  developer,
  onDeveloper,
}: {
  trigger: ReactNode;
  provider: ReactNode;
  developer: boolean;
  onDeveloper: (on: boolean) => void;
}) {
  return (
    <Panel title="Settings" trigger={trigger}>
      <h3>AI</h3>
      {provider}
      <h3>Developer</h3>
      <label className="toggle">
        <input
          type="checkbox"
          checked={developer}
          onChange={(e) => onDeveloper(e.target.checked)}
        />
        <span>
          Developer mode
          <small>Show definitions, live state and model output in app windows.</small>
        </span>
      </label>
    </Panel>
  );
}
