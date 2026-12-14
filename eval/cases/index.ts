import type { Case, Split } from "../src/types.ts";
import { dev } from "./dev.ts";
import { heldout } from "./heldout.ts";

export const suite: { split: Split; test: Case }[] = [
  ...dev.map((test) => ({ split: "dev" as const, test })),
  ...heldout.map((test) => ({ split: "heldout" as const, test })),
];
