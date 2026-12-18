type Run = { date: string; km: number };

async function post<T>(path: string, body: unknown = {}): Promise<T> {
  const response = await fetch("/api/coros/" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) throw Error("Connect COROS in Settings to see your runs.");
  if (!response.ok) throw new Error(data.error ?? "COROS is unavailable");
  return data as T;
}

export async function connectCoros() {
  const returnTo = location.pathname + location.search + location.hash;
  const { url } = await post<{ url: string }>("connect", { returnTo });
  location.assign(url);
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

export async function fetchRuns(range: { start: string; end: string }) {
  const { runs } = await post<{ runs: Run[] }>("runs", range);
  return runs.filter((run) => run.date >= range.start && run.date <= range.end);
}
