import { z } from "zod";

const key = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/);
export const binding = z.strictObject({
  source: key,
  parameters: z.array(z.strictObject({ key, value: z.string().trim().min(1).max(100) })).max(8),
  field: key,
  operation: z.enum(["first", "count", "sum", "mean", "min", "max"]),
  groupBy: key.nullable(),
  label: z.string().trim().min(1).max(60),
  goal: z.number().positive().nullable(),
});
export const dashboard = z.array(binding).min(1).max(12);
export type Dashboard = z.infer<typeof dashboard>;
export type Binding = Dashboard[number];
export type DataRow = Record<string, string | number>;

export function measure(binding: Binding, rows: DataRow[]) {
  const { field, operation, groupBy } = binding;
  function aggregate(group: DataRow[]) {
    if (operation === "count") return group.length;
    if (!group.length && operation !== "sum") return null;
    if (operation === "first") return group[0][field];
    const values = group.map((row) => {
      const value = row[field];
      if (typeof value !== "number" || !Number.isFinite(value))
        throw Error("Expected numeric data");
      return value;
    });
    if (operation === "max") return Math.max(...values);
    if (operation === "min") return Math.min(...values);
    const total = values.reduce((sum, value) => sum + value, 0);
    return operation === "mean" ? total / values.length : total;
  }
  if (!groupBy) return [{ label: binding.label, value: aggregate(rows) }];
  const groups = new Map<string, DataRow[]>();
  for (const row of rows) {
    const key = String(row[groupBy]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  return [...groups].map(([label, group]) => ({ label, value: aggregate(group) }));
}
