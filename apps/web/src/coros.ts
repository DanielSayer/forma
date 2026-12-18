export type WeeklyRuns = { km: number; previousKm: number; runs: number; daily: number[] };
type Run = { date: string; km: number };

async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const response = await fetch("/api/coros/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "COROS is unavailable");
  return data as T;
}

const iso = (day: Date) =>
  [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((n) => String(n).padStart(2, "0"))
    .join("-");

function addDays(day: Date, days: number) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
}

export function mondayOf(now: Date) {
  return addDays(now, -((now.getDay() + 6) % 7));
}

const round = (km: number) => Math.round(km * 100) / 100;

export function weeklyTotals(runs: Run[], now: Date): WeeklyRuns {
  const monday = mondayOf(now);
  const week = Array.from({ length: 7 }, (_, i) => iso(addDays(monday, i)));
  const previous = new Set(Array.from({ length: 7 }, (_, i) => iso(addDays(monday, i - 7))));
  const daily = week.map(() => 0);
  let previousKm = 0;
  let count = 0;
  for (const run of runs) {
    const index = week.indexOf(run.date);
    if (index >= 0) {
      daily[index] += run.km;
      count++;
    } else if (previous.has(run.date)) previousKm += run.km;
  }
  return {
    km: round(daily.reduce((a, b) => a + b, 0)),
    previousKm: round(previousKm),
    runs: count,
    daily: daily.map(round),
  };
}

export function connectCoros(): void {
  const returnTo = location.pathname + location.search + location.hash;
  void post<{ url: string }>("connect", { returnTo }).then(
    ({ url }) => location.assign(url),
    (e) => console.error(e),
  );
}

export async function disconnectCoros(): Promise<void> {
  const { revoked } = await post<{ revoked: boolean }>("disconnect");
  if (!revoked)
    throw new Error(
      "Disconnected locally. COROS did not confirm revocation; remove Forma in COROS.",
    );
}

export async function corosConnected(): Promise<boolean> {
  return (await post<{ connected: boolean }>("status")).connected;
}

// Weeks run Monday to Sunday in the browser's local time. COROS dates activities in the
// account timezone, so a run near midnight can land on another day if the two differ.
export async function fetchRuns(now = new Date()): Promise<WeeklyRuns> {
  const monday = mondayOf(now);
  const { runs } = await post<{ runs: Run[] }>("runs", {
    start: iso(addDays(monday, -7)),
    end: iso(now),
  });
  return weeklyTotals(runs, now);
}
