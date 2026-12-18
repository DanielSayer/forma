import { useEffect, useState } from "react";
import { connections } from "./connectors";
import { Button } from "./ui/button";

export function Connections() {
  return (
    <>
      {connections.map((connection) => (
        <Connection key={connection.id} connection={connection} />
      ))}
    </>
  );
}
function Connection({ connection }: { connection: (typeof connections)[number] }) {
  const [connected, setConnected] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    connection.connected().then(setConnected, () => setError("Unable to check the connection."));
  }, [connection]);
  async function toggle() {
    setBusy(true);
    setError("");
    try {
      if (connected) {
        await connection.disconnect();
        setConnected(false);
      } else {
        await connection.connect();
        setConnected(await connection.connected());
        window.dispatchEvent(new Event("forma.sourceChange"));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection unavailable.");
      if (connected) setConnected(await connection.connected().catch(() => false));
    } finally {
      if (connected) {
        window.dispatchEvent(new Event("forma.sourceChange"));
      }
      setBusy(false);
    }
  }
  return (
    <section className="source-connection">
      <h3>{connection.name}</h3>
      <p>
        Anyone using this device can see connected readings, including pinned widgets. Voice replies
        keep private values on screen.
      </p>
      <Button disabled={busy || connected === undefined} onClick={() => void toggle()}>
        {connected ? "Disconnect" : "Connect"} {connection.name}
      </Button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
