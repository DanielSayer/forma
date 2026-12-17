export type Value = string | number | boolean | (string | number | boolean)[];
export type State = Record<string, Value>;

// Locators are case-insensitive regular expressions matched against visible labels.
// `in` narrows a locator to the smallest container whose visible text matches and that holds
// a target. For `see`, it picks the smallest matching container with two or more controls.
export type Step =
  | { seconds: number }
  | { click: string; in?: string; nth?: number; times?: number; ifVisible?: boolean }
  | { type: string; text: string; in?: string }
  | { toggle: string; in?: string; nth?: number }
  | { see: string; in?: string; orHighlight?: string }
  | { change: string; by: number }
  | { notSee: string }
  | { count: string; kind?: string; n: number };

export type Seed = { definition: unknown; state: State; checked?: Record<string, number[]> };

export type Case = {
  id: string;
  category: string;
  prompt: string;
  // Edits start from a hand-written app with live values that differ from its defaults.
  seed?: Seed;
  // Checked immediately after the edit installs, before any interaction.
  preserve?: Step[];
  steps: Step[];
  // Requests the runtime is not expected to support yet. Reported separately.
  gap?: boolean;
};

export type Split = "dev" | "heldout";

export type Stage = "transport" | "parse" | "structure" | "semantic" | "preserve" | "behaviour";

export type Reply = {
  status: number;
  body: {
    raw?: string;
    definition?: unknown;
    model?: string;
    input?: number;
    output?: number;
    ms?: number;
    error?: string;
  };
  wallMs: number;
};

export type Score = {
  valid: boolean;
  // First stage that failed, absent when everything passed.
  failed?: Stage;
  reason?: string;
  preserved?: boolean;
  behaved?: boolean;
  failedStep?: number;
};

export type Attempt = Score & {
  run: string;
  case: string;
  split: Split;
  category: string;
  edit: boolean;
  gap: boolean;
  repeat: number;
  attempt: number;
  provider: string;
  model?: string;
  status: number;
  input?: number;
  output?: number;
  serverMs?: number;
  wallMs: number;
  raw?: string;
  decoded?: unknown;
};

// Why a run stopped before its plan finished. The stopped trial is excluded from rates.
export type Abort = {
  kind: "auth" | "quota" | "error" | "limit";
  reason: string;
  case: string;
  repeat: number;
  attempt: number;
  status?: number;
  // Generation requests sent, including the one that failed.
  requests: number;
  // Tokens the failing reply reported, if any.
  input?: number;
  output?: number;
};
