import { Button } from "./ui/button";
import { Panel } from "./Panel";
import { CodeXml } from "lucide-react";
import type { Entry } from "./library";
export type Result = {
  definition: unknown;
  raw: string;
  model: string;
  input?: number;
  output?: number;
  ms: number;
  error?: string;
};

export function Inspector({
  revision,
  result,
  error,
}: {
  revision?: Entry;
  result?: Result;
  error: string;
}) {
  const app = revision?.app;
  return (
    <Panel
      title="Inspector"
      trigger={
        <Button variant="ghost" aria-label="Inspector">
          <CodeXml />
          <span className="nav-label">Inspector</span>
        </Button>
      }
    >
      {result && (
        <p>
          {result.model} · {result.input ?? "?"} tokens in · {result.output ?? "?"} out ·{" "}
          {result.ms} ms
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {app && (
        <>
          <h3>Live state</h3>
          <pre>{JSON.stringify(app.state, null, 2)}</pre>
          {Object.keys(app.checked).length > 0 && (
            <>
              <h3>Checked row indices</h3>
              <pre>{JSON.stringify(app.checked, null, 2)}</pre>
            </>
          )}
          <h3>Definition, revision {revision?.version}</h3>
          <pre>{JSON.stringify(app.definition, null, 2)}</pre>
        </>
      )}
      {result && (
        <>
          <h3>Model output</h3>
          <pre>{result.raw}</pre>
        </>
      )}
      {!app && !result && (
        <p>Build an app to inspect its definition, live state and generation time.</p>
      )}
    </Panel>
  );
}
