import type { Entry, Library } from "./library";
import { players } from "./liveValues";

/**
 * The value the conversation last changed by name, so "everyone else" can leave it out. It lives
 * only in memory for the current screen: callers drop it on navigation, generation and any turn
 * that fails or asks a question back, and a reload forgets it.
 */
export type Context = {
  entry: string;
  version: number;
  definition: string;
  active: string | null;
  key: string;
  unit?: string;
  /** The comparable values the target belonged to when it was named. */
  group: string[];
};

export function remember(library: Library, entry: Entry, key: string, unit?: string): Context {
  return {
    entry: entry.id,
    version: entry.version,
    definition: JSON.stringify(entry.app.definition),
    active: library.active,
    key,
    unit,
    group: players(entry.app).map((v) => v.key),
  };
}

/** The app and value a context still identifies, or null when anything about them has moved on. */
export function recall(
  context: Context | null,
  library: Library,
): { entry: Entry; key: string; group: string[] } | null {
  if (!context || library.active !== context.active) return null;
  const entry = library.entries.find((e) => e.id === context.entry && !e.deleted);
  if (!entry || entry.version !== context.version) return null;
  if (JSON.stringify(entry.app.definition) !== context.definition) return null;
  return { entry, key: context.key, group: context.group };
}
