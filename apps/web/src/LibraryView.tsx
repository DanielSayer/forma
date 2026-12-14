import { useState } from "react";
import { Button } from "./ui/button";
import { renameApp, duplicateApp, deleteApp, restoreApp, rollback, type Library } from "./library";
import type { Command } from "./commands";

export function LibraryView({
  library,
  dispatch,
  change,
}: {
  library: Library;
  dispatch: (c: Command) => void;
  change: (make: () => Library) => void;
}) {
  const [query, setQuery] = useState("");
  const [trash, setTrash] = useState(false);
  const entries = library.entries.filter(
    (e) =>
      Boolean(e.deleted) === trash && e.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <section className="catalogue">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">{trash ? "Deleted apps" : "Library"}</h2>
        <Button
          variant="outline"
          onClick={() => {
            setTrash(!trash);
            setQuery("");
          }}
        >
          {trash ? "All apps" : "Deleted apps"}
        </Button>
      </div>
      <input
        aria-label="Search apps"
        placeholder="Search apps"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {!entries.length && (
        <p>
          {query
            ? "No matching apps."
            : trash
              ? "No deleted apps."
              : "Describe your first app below."}
        </p>
      )}
      {entries.map(({ id, name, history, version }) => {
        const pinned = library.widgets.some((w) => w.id === id);
        return (
          <article key={id}>
            <div className="flex items-center justify-between gap-2">
              {trash ? (
                <>
                  <strong>{name}</strong>
                  <Button onClick={() => change(() => restoreApp(library, id))}>Restore</Button>
                </>
              ) : (
                <>
                  <button
                    className="text-left font-semibold py-3"
                    onClick={() => dispatch({ type: "open", id })}
                  >
                    {name}
                  </button>
                  <Button
                    variant="outline"
                    onClick={() => dispatch({ type: pinned ? "unpin" : "pin", id })}
                  >
                    {pinned ? "Unpin" : "Pin to Home"}
                  </Button>
                </>
              )}
            </div>
            {!trash && (
              <details>
                <summary>Manage · Version {version}</summary>
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const value = window.prompt("App name", name);
                      if (value !== null) change(() => renameApp(library, id, value));
                    }}
                  >
                    Rename
                  </Button>
                  <Button variant="ghost" onClick={() => change(() => duplicateApp(library, id))}>
                    Duplicate
                  </Button>
                  <Button
                    variant="ghost"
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
                {history.map((h) => (
                  <details key={h.version}>
                    <summary>Version {h.version}</summary>
                    <pre>{JSON.stringify(h.definition, null, 2)}</pre>
                    <Button onClick={() => change(() => rollback(library, id, h.version))}>
                      Restore version {h.version}
                    </Button>
                  </details>
                ))}
              </details>
            )}
          </article>
        );
      })}
    </section>
  );
}
