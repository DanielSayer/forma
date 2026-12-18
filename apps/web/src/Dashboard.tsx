import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { Binding, Dashboard as Bindings } from "@forma/runtime";
import { sources } from "./connectors";
import { formatValue, type Reading } from "./dataSources";
import "./dashboard.css";

type Result = { reading: Reading } | { error: string };
export function Dashboard({ bindings }: { bindings: Bindings }) {
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh(force = false) {
      if (pending || document.hidden) return;
      pending = true;
      const next = await Promise.all(
        bindings.map(async (binding) => {
          try {
            return { reading: await sources.read(binding, force) };
          } catch (error) {
            return { error: error instanceof Error ? error.message : "Source unavailable." };
          }
        }),
      );
      if (active) {
        setResults(next);
        setLoading(false);
      }
      pending = false;
    }
    const unsubscribe = bindings.map((binding, i) => {
      try {
        return sources.subscribe(binding, (result) =>
          setResults((previous) => {
            const next = [...previous];
            next[i] = result;
            return next;
          }),
        );
      } catch {
        return undefined;
      }
    });
    void refresh(retry > 0);
    const resume = () => void refresh();
    const timer = setInterval(resume, 60000);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    return () => {
      active = false;
      for (const stop of unsubscribe) stop?.();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
    };
  }, [bindings, retry]);
  const times = results.flatMap((result) => ("reading" in result ? [result.reading.time] : []));
  const names = [
    ...new Set(
      bindings.map((binding) => {
        try {
          return sources.resolve(binding).provider.name;
        } catch {
          return binding.source;
        }
      }),
    ),
  ];
  return (
    <div className="readings" aria-busy={loading}>
      {bindings.map((binding, i) => {
        const result = results[i];
        if (!result) return <div key={i}>{binding.label} …</div>;
        if ("error" in result)
          return (
            <div key={i} role="status">
              <b>{binding.label}</b> · {result.error}
            </div>
          );
        return <Metric key={i} binding={binding} reading={result.reading} />;
      })}
      <footer>
        <span>
          {names.join(" · ")}
          {times.length > 0 &&
            " · " +
              new Date(Math.min(...times)).toLocaleTimeString(undefined, {
                hour: "2-digit",
                minute: "2-digit",
              })}
        </span>
        <button
          type="button"
          aria-label="Refresh readings"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setRetry(retry + 1);
          }}
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </footer>
    </div>
  );
}
function Metric({ binding, reading }: { binding: Binding; reading: Reading }) {
  const { values, unit, stale, time } = reading;
  const { label, groupBy, goal } = binding;
  const max = Math.max(0, ...values.map(({ value }) => (typeof value === "number" ? value : 0)));
  return (
    <section aria-label={label}>
      {stale && (
        <small>Offline or unavailable · Last updated {new Date(time).toLocaleString()}</small>
      )}
      {groupBy && <b>{label}</b>}
      {!values.length && <span> No data</span>}
      {values.map(({ label: key, value }) => (
        <div key={key} className={groupBy ? "series" : "measure"}>
          <span>{key}</span>
          {groupBy && typeof value === "number" && max > 0 && value >= 0 && (
            <progress aria-label={key} value={value} max={max} />
          )}
          <strong>{formatValue(value, unit)}</strong>
          {goal !== null && typeof value === "number" && (
            <div className="target">
              <progress aria-label={key + " goal"} max={goal} value={Math.max(0, value)} />
              <span>
                {formatValue(goal, unit)} goal ·{" "}
                {value >= goal ? "Reached" : formatValue(goal - value, unit) + " remaining"}
              </span>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
