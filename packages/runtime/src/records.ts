export type Scalar = string | number | boolean;
export type Row = { id: string; [column: string]: Scalar };
export const columnTypes = ["string", "number", "boolean"] as const;
export type ColumnType = (typeof columnTypes)[number];
export type Columns = Record<string, ColumnType>;
export type Collections = Record<string, Columns>;

export const maxRows = 500;
const defaults: Record<ColumnType, Scalar> = { string: "", number: 0, boolean: false };

export function columnType(columns: Columns, name: unknown): ColumnType | undefined {
  return typeof name === "string" && Object.hasOwn(columns, name) ? columns[name] : undefined;
}

export function cell(value: unknown, type: ColumnType, column: string): Scalar {
  const valid =
    typeof value === type &&
    (type !== "number" || Number.isFinite(value)) &&
    (type !== "string" || (value as string).length <= 2000);
  if (!valid) throw Error(`Expected a ${type} for ${column}`);
  return value as Scalar;
}

export function blankRow(id: string, columns: Columns): Row {
  const row: Row = { id };
  for (const [column, type] of Object.entries(columns)) row[column] = defaults[type];
  return row;
}

// Unlike randomUUID, getRandomValues also works outside secure contexts such as LAN previews.
export function newId(rows: Row[]): string {
  const taken = new Set(rows.map((row) => row.id));
  for (;;) {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    if (!taken.has(id)) return id;
  }
}

/** Validates saved records against the current columns, filling columns added since. */
export function restoreRows(input: unknown, columns: Columns, list: string): Row[] {
  if (!Array.isArray(input) || input.length > maxRows) throw Error("Invalid records in " + list);
  const ids = new Set<string>();
  return input.map((raw: unknown) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
      throw Error("Invalid records in " + list);
    const { id, ...values } = raw as Record<string, unknown>;
    if (typeof id !== "string" || !id || ids.has(id))
      throw Error("Records in " + list + " need unique ids");
    ids.add(id);
    const row = blankRow(id, columns);
    for (const [column, value] of Object.entries(values)) {
      const type = columnType(columns, column);
      if (!type) throw Error(`Cannot remove column ${list}.${column}`);
      row[column] = cell(value, type, `${list}.${column}`);
    }
    return row;
  });
}
