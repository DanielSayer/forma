import { useState, type ReactNode } from "react";
import { Connections } from "./Connections";
import { Panel } from "./Panel";
import { CodeXml } from "lucide-react";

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
    <Panel title="Settings" trigger={trigger} className="settings-panel">
      {provider}
      <Connections />
      <label className="toggle">
        <CodeXml aria-hidden="true" />
        <span>
          Developer mode
          <small>Inspect app data, definitions and AI output.</small>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Developer mode"
          checked={developer}
          onChange={(e) => onDeveloper(e.target.checked)}
        />
      </label>
    </Panel>
  );
}
