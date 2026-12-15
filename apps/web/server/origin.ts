import type { IncomingMessage } from "node:http";

const loopback = ["localhost", "127.0.0.1", "[::1]"];

export function allowedRequest(req: IncomingMessage): boolean {
  const { origin, host } = req.headers;
  if (req.method !== "POST" || req.headers["content-type"] !== "application/json") return false;
  return loopback.some(
    (name) => host === name + ":" + req.socket.localPort && origin === "http://" + host,
  );
}
