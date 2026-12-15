import type { IncomingMessage } from "node:http";

/** The Android WebView origin, set by `androidScheme` in capacitor.config.ts. */
export const deviceOrigin = "http://localhost";
const loopback = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Accepts JSON posts from a page served by this server. With the device bridge enabled it also
 * accepts the bundled Android app, reaching this server through `adb reverse`. Requiring a
 * loopback Host header keeps DNS rebinding out in both cases.
 */
export function allowedRequest(req: IncomingMessage, bridge: boolean): boolean {
  const { origin, host } = req.headers;
  if (req.method !== "POST" || req.headers["content-type"] !== "application/json" || !origin)
    return false;
  const hosts = loopback.map((name) => name + ":" + req.socket.localPort);
  if (hosts.some((h) => origin === "http://" + h)) return new URL(origin).host === host;
  return bridge && origin === deviceOrigin && hosts.includes(host ?? "");
}
