import { useEffect, useState, type CSSProperties } from "react";
import { ChevronDown, Ellipsis, Plus, X } from "lucide-react";
import { Button } from "./ui/button";
import {
  deleteApp,
  duplicateApp,
  renameApp,
  restoreApp,
  rollback,
  type Entry,
  type Library,
} from "./library";
import type { Command } from "./commands";
import { initials } from "./home-model";

/** Every saved app, opened by swiping up from the dock or tapping Apps. */
export function AppDrawer({
  library,
  developer,
  dispatch,
  change,
  onClose,
  onNewApp,
}: {
  library: Library;
  developer: boolean;
  dispatch: (c: Command) => void;
  change: (make: () => Library) => void;
  onClose: () => void;
  onNewApp: () => void;
}) {
  const [query, setQuery] = useState("");
  const [trash, setTrash] = useState(false);
  const [managing, setManaging] = useState<string>();
  const entries = library.entries.filter(
    (e) =>
      Boolean(e.deleted) === trash && e.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = library.entries.find((e) => e.id === managing && !e.deleted);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClose]);

  return (
    <div className="os-drawer" role="dialog" aria-modal="true" aria-label="Apps">
      <div className="drawer-bar">
        <input
          aria-label="Search apps"
          placeholder="Search apps"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button
          variant="ghost"
          aria-pressed={trash}
          onClick={() => {
            setTrash(!trash);
            setManaging(undefined);
          }}
        >
          {trash ? "All apps" : "Deleted apps"}
        </Button>
        <Button variant="ghost" size="icon-lg" aria-label="Close apps" onClick={onClose}>
          <ChevronDown />
        </Button>
      </div>
      <ul className="drawer-grid">
        {!trash && !query && (
          <li>
            <button type="button" className="drawer-app" onClick={onNewApp}>
              <span className="app-icon new" aria-hidden="true">
                <Plus />
              </span>
              <span>New app</span>
            </button>
          </li>
        )}
        {entries.map((entry) => (
          <li key={entry.id}>
            {trash ? (
              <div className="drawer-app">
                <AppIcon name={entry.name} />
                <span>{entry.name}</span>
                <Button size="sm" onClick={() => change(() => restoreApp(library, entry.id))}>
                  Restore
                </Button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="drawer-app"
                  aria-label={"Open " + entry.name}
                  onClick={() => dispatch({ type: "open", id: entry.id })}
                >
                  <AppIcon name={entry.name} />
                  <span>{entry.name}</span>
                </button>
                <button
                  type="button"
                  className="drawer-more"
                  aria-label={"Manage " + entry.name}
                  aria-expanded={managing === entry.id}
                  onClick={() => setManaging(managing === entry.id ? undefined : entry.id)}
                >
                  <Ellipsis />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {!entries.length && (
        <p className="drawer-empty">
          {query ? "No matching apps." : trash ? "No deleted apps." : "Ask Forma to make one."}
        </p>
      )}
      {selected && (
        <Manage
          entry={selected}
          library={library}
          developer={developer}
          dispatch={dispatch}
          change={change}
          onClose={() => setManaging(undefined)}
        />
      )}
    </div>
  );
}

function Manage({
  entry,
  library,
  developer,
  dispatch,
  change,
  onClose,
}: {
  entry: Entry;
  library: Library;
  developer: boolean;
  dispatch: (c: Command) => void;
  change: (make: () => Library) => void;
  onClose: () => void;
}) {
  const { id, name, version, history } = entry;
  const pinned = library.widgets.some((w) => w.id === id);
  return (
    <section className="drawer-manage glass" aria-label={"Manage " + name}>
      <header>
        <AppIcon name={name} />
        <div>
          <h2>{name}</h2>
          <span>Version {version}</span>
        </div>
        <Button variant="ghost" size="icon-lg" aria-label="Close" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div className="manage-actions">
        <Button variant="outline" onClick={() => dispatch({ type: pinned ? "unpin" : "pin", id })}>
          {pinned ? "Unpin from Home" : "Pin to Home"}
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            const value = window.prompt("App name", name);
            if (value !== null) change(() => renameApp(library, id, value));
          }}
        >
          Rename
        </Button>
        <Button variant="outline" onClick={() => change(() => duplicateApp(library, id))}>
          Duplicate
        </Button>
        <Button
          variant="outline"
          className="text-destructive"
          onClick={() => {
            if (
              confirm(
                "Move " +
                  name +
                  " to Deleted apps? Its widget and weekly schedule will be removed.",
              )
            )
              change(() => deleteApp(library, id));
          }}
        >
          Delete
        </Button>
      </div>
      {history.length > 0 && (
        <details>
          <summary>Earlier versions</summary>
          {history.map((h) => (
            <div key={h.version} className="manage-version">
              <span>Version {h.version}</span>
              <Button size="sm" onClick={() => change(() => rollback(library, id, h.version))}>
                Restore version {h.version}
              </Button>
              {developer && <pre>{JSON.stringify(h.definition, null, 2)}</pre>}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

export function AppIcon({ name }: { name: string }) {
  let hue = 0;
  for (const c of name) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return (
    <span className="app-icon" aria-hidden="true" style={{ "--hue": hue } as CSSProperties}>
      {initials(name)}
    </span>
  );
}
