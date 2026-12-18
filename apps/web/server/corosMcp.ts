export class CorosAuthError extends Error {}
export class CorosUnavailable extends Error {}

export type RunRecord = { date: string; km: number };

// COROS activity sport codes for outdoor, indoor, trail and track running.
export const runningSportCodes = [100, 101, 102, 103];
const recordLimit = 200;
const protocolVersion = "2025-06-18";

async function rpcResult(response: Response, id: number) {
  if (response.status === 401 || response.status === 403) throw new CorosAuthError();
  if (!response.ok) throw new CorosUnavailable(`COROS MCP returned ${response.status}`);
  const type = response.headers.get("content-type") ?? "";
  const text = await response.text();
  const messages = type.includes("text/event-stream")
    ? text
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => JSON.parse(line.slice(5)))
    : [JSON.parse(text)];
  const message = messages.find((m) => m?.id === id);
  if (!message) throw new CorosUnavailable("COROS MCP sent no response");
  if (message.error) throw new CorosUnavailable(`COROS MCP error: ${message.error.message}`);
  return message.result;
}

export async function callCorosTool(
  endpoint: string,
  access: string,
  name: string,
  args: Record<string, unknown>,
) {
  const headers: Record<string, string> = {
    authorization: "Bearer " + access,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  const post = (body: unknown) =>
    fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  const init = await post({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion, capabilities: {}, clientInfo: { name: "Forma", version: "0.1" } },
  });
  const session = init.headers.get("mcp-session-id");
  const negotiated = (await rpcResult(init, 1))?.protocolVersion ?? protocolVersion;
  if (session) headers["mcp-session-id"] = session;
  headers["mcp-protocol-version"] = negotiated;
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });
  const result = await rpcResult(
    await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name, arguments: args } }),
    2,
  );
  if (session)
    void fetch(endpoint, { method: "DELETE", headers, signal: AbortSignal.timeout(5000) }).catch(
      () => {},
    );
  const text = (result?.content ?? [])
    .filter((c: { type: string }) => c.type === "text")
    .map((c: { text: string }) => c.text)
    .join("\n");
  if (result?.isError) throw new CorosUnavailable(text || "COROS tool failed");
  return { text, structured: result?.structuredContent };
}

const compact = (date: string) => date.replaceAll("-", "");

export async function queryRuns(endpoint: string, access: string, start: string, end: string) {
  const { text } = await callCorosTool(endpoint, access, "querySportRecords", {
    startDate: compact(start),
    endDate: compact(end),
    sportTypeCodes: runningSportCodes,
    limit: recordLimit,
  });
  const runs = parseSportRecords(text);
  if (runs.length >= recordLimit) throw new CorosUnavailable("Too many COROS activities to total");
  return runs;
}

// querySportRecords answers in text: a header with the record count, then numbered entries
// such as "1. Run(100) — 2026-10-03" followed by "Duration: 2:12:38 | Distance: 12.03 km".
// The request already filters by sport code, so every entry counts as a run.
export function parseSportRecords(text: string): RunRecord[] {
  if (text.trimStart().startsWith('"')) text = JSON.parse(text);
  const expected = /\((\d+) records?\)/i.exec(text);
  const blocks = text.split(/^\s*\d+\.\s+/m).slice(1);
  if (!expected && !/\b0 records?\b|no (sport )?records/i.test(text) && blocks.length === 0)
    throw new CorosUnavailable("Unrecognised COROS activity response");
  const runs = blocks.map((block) => {
    const date = /(\d{4})-(\d{2})-(\d{2})/.exec(block);
    const distance = /Distance:\s*([\d.,]+)\s*(km|mi|m)\b/i.exec(block);
    if (!date || !distance) throw new CorosUnavailable("Unrecognised COROS activity record");
    const value = Number(distance[1].replace(",", ""));
    const unit = distance[2].toLowerCase();
    const km = unit === "km" ? value : unit === "mi" ? value * 1.609344 : value / 1000;
    if (!Number.isFinite(km)) throw new CorosUnavailable("Unrecognised COROS distance");
    return { date: date[0], km };
  });
  if (expected && Number(expected[1]) !== runs.length)
    throw new CorosUnavailable("Incomplete COROS activity response");
  return runs;
}
