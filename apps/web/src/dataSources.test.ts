import { expect, test } from "vitest";
import type { Binding } from "@forma/runtime";
import { Sources, type Source } from "./dataSources";

const usage: Binding = {
  source: "power",
  parameters: [{ key: "room", value: "Study" }],
  operation: "sum",
  field: "usage",
  label: "Today",
  goal: 10,
  groupBy: null,
};
const meter: Source = {
  name: "Power meter",
  description: "Energy usage",
  fields: { usage: { type: "number", unit: "kWh" }, room: { type: "text" } },
  parameters: { room: "Room name" },
  refreshMs: 60000,
  async read({ room }) {
    return [
      { room, usage: 2 },
      { room, usage: 4 },
    ];
  },
};
test("a registered source supplies several live metrics from one snapshot, with stale public data on outage", async () => {
  let reads = 0;
  const sources = new Sources({
    power: {
      ...meter,
      async read(params) {
        if (++reads > 1) throw Error("Offline");
        return meter.read(params);
      },
    },
  });
  const [sum, average] = await Promise.all([
    sources.read(usage),
    sources.read({ ...usage, operation: "mean" }),
  ]);
  expect(sum).toMatchObject({ values: [{ label: "Today", value: 6 }], unit: "kWh", stale: false });
  expect(average.values[0].value).toBe(3);
  expect(await sources.read(usage, true)).toEqual({ ...sum, stale: true });
  sources.clear();
  await expect(sources.read(usage)).rejects.toThrow("Offline");
});
test("reject unknown connectors, extra arguments, invalid fields and text arithmetic before fetching", () => {
  const sources = new Sources({ power: meter });
  for (const patch of [
    { source: "constructor" },
    { parameters: [] },
    { field: "password" },
    { field: "room" },
    { groupBy: "secret" },
  ]) {
    expect(() => sources.resolve({ ...usage, ...patch })).toThrow();
  }
});
test("a failed refresh cannot expose old private readings or make a public snapshot appear fresh", async () => {
  for (const privateSource of [false, true]) {
    let online = true;
    const sources = new Sources({
      power: {
        ...meter,
        private: privateSource,
        async read(params) {
          if (!online) throw Error("Unavailable");
          return meter.read(params);
        },
      },
    });
    await sources.read(usage);
    online = false;
    for (const force of [true, false]) {
      if (privateSource) await expect(sources.read(usage, force)).rejects.toThrow("Unavailable");
      else expect((await sources.read(usage, force)).stale).toBe(true);
    }
  }
});
