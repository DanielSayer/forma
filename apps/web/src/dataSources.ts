import { measure, type Binding, type DataRow } from "@forma/runtime";

export type Source = {
  name: string;
  description: string;
  parameters: Record<string, string>;
  fields: Record<string, { type: "text" | "number"; unit?: string }>;
  refreshMs: number;
  private?: boolean;
  validate?: (parameters: Record<string, string>) => void;
  read: (parameters: Record<string, string>) => Promise<DataRow[]>;
};
type Snapshot = { rows: DataRow[]; time: number };
type Cache = { failed?: boolean; snapshot?: Snapshot; pending?: Promise<Snapshot> };
export class Sources {
  private listeners = new Set<(key: string, snapshot?: Snapshot, error?: unknown) => void>();
  subscribe(binding: Binding, update: (result: { reading: Reading } | { error: string }) => void) {
    const { key, unit } = this.resolve(binding);
    const listener = (changed: string, snapshot?: Snapshot, error?: unknown) => {
      if (key !== changed) return;
      if (!snapshot)
        return update({ error: error instanceof Error ? error.message : "Source unavailable." });
      update({
        reading: {
          values: measure(binding, snapshot.rows),
          unit,
          time: snapshot.time,
          stale: !!error,
        },
      });
    };
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  private cache = new Map<string, Cache>();
  constructor(private sources: Record<string, Source>) {}
  catalogue() {
    return Object.entries(this.sources).map(([id, { name, description, parameters, fields }]) => ({
      id,
      name,
      description,
      parameters,
      fields,
    }));
  }
  resolve(binding: Binding) {
    const { source, parameters, field, groupBy, operation, goal } = binding;
    if (!Object.hasOwn(this.sources, source)) throw Error("Unknown data source.");
    const provider = this.sources[source];
    const keys = Object.keys(provider.parameters).sort();
    const params = Object.fromEntries(parameters.map((p) => [p.key, p.value]));
    if (keys.length !== parameters.length || keys.some((k) => !Object.hasOwn(params, k)))
      throw Error("Check the parameters for " + provider.name + ".");
    provider.validate?.(params);
    if (
      !Object.hasOwn(provider.fields, field) ||
      (groupBy !== null && !Object.hasOwn(provider.fields, groupBy))
    )
      throw Error("Unknown field for " + provider.name + ".");
    const column = provider.fields[field];
    if (column.type === "text" && operation !== "count" && (operation !== "first" || goal !== null))
      throw Error("Choose a numeric field.");
    const key = JSON.stringify([source, ...keys.map((k) => params[k])]);
    return { provider, params, key, unit: operation === "count" ? "" : (column.unit ?? "") };
  }
  clear() {
    this.cache.clear();
  }
  async read(binding: Binding, force = false) {
    const { provider, params, key, unit } = this.resolve(binding);
    const cache: Cache = this.cache.get(key) ?? {};
    if (this.cache.size >= 64 && !this.cache.has(key))
      this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, cache);
    let result = cache.snapshot;
    let stale = false;
    if (
      force ||
      cache.failed ||
      cache.pending ||
      !result ||
      Date.now() - result.time >= provider.refreshMs ||
      new Date(result.time).toDateString() !== new Date().toDateString()
    ) {
      cache.pending ??= provider
        .read(params)
        .then((rows) => {
          if (
            rows.length > 10000 ||
            rows.some((row) =>
              Object.entries(provider.fields).some(([field, spec]) => {
                const value = row[field];
                return spec.type === "text"
                  ? typeof value !== "string"
                  : typeof value !== "number" || !Number.isFinite(value);
              }),
            )
          )
            throw Error("Invalid readings from " + provider.name + ".");
          if (this.cache.get(key) !== cache) throw Error("Data source changed.");
          cache.failed = false;
          cache.snapshot = { rows, time: Date.now() };
          for (const listener of this.listeners) listener(key, cache.snapshot);
          return cache.snapshot;
        })
        .catch((error) => {
          cache.failed = true;
          if (provider.private) cache.snapshot = undefined;
          if (this.cache.get(key) === cache)
            for (const listener of this.listeners) listener(key, cache.snapshot, error);
          throw error;
        })
        .finally(() => {
          cache.pending = undefined;
        });
      try {
        result = await cache.pending;
      } catch (error) {
        if (!result || provider.private) throw error;
        stale = true;
      }
    }
    return { values: measure(binding, result.rows), time: result.time, stale, unit };
  }
}
export type Reading = Awaited<ReturnType<Sources["read"]>>;
export function formatValue(value: number | string | null, unit: string) {
  if (value === null) return "No data";
  if (typeof value === "string") return value;
  return (
    value.toLocaleString(undefined, { maximumFractionDigits: 2 }) +
    (unit && !/^[°%]/.test(unit) ? " " : "") +
    unit
  );
}
