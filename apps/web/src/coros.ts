import { registerPlugin } from "@capacitor/core";
type Run = { date: string; km: number };
const native = registerPlugin<{
  status(): Promise<{ connected: boolean }>;
  connect(): Promise<void>;
  disconnect(): Promise<{ revoked: boolean }>;
  runs(range: { start: string; end: string }): Promise<{ runs: Run[] }>;
}>("FormaCoros");
export function connectCoros() {
  return native.connect();
}
export async function corosConnected() {
  return (await native.status()).connected;
}
export async function disconnectCoros() {
  if (!(await native.disconnect()).revoked)
    throw Error("Disconnected locally. Remove Forma in COROS to revoke access.");
}
export async function fetchRuns(range: { start: string; end: string }) {
  return (await native.runs(range)).runs;
}
