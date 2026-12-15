import { useEffect, useState, type ReactNode } from "react";
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Wifi,
  WifiOff,
} from "lucide-react";

type Battery = { level: number; charging: boolean };
type BatteryManager = Battery & EventTarget;

/** Connection, battery and time, like a phone's status bar. `settings` is the gear. */
export function StatusBar({ now, settings }: { now: Date; settings: ReactNode }) {
  const online = useOnline();
  const battery = useBattery();
  return (
    <div className="os-status glass" role="group" aria-label="Status">
      {online ? (
        <Wifi aria-label="Online" role="img" />
      ) : (
        <WifiOff aria-label="Offline" role="img" />
      )}
      {battery && <BatteryIcon {...battery} />}
      <time dateTime={now.toISOString()}>
        {now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
      </time>
      {settings}
    </div>
  );
}

function BatteryIcon({ level, charging }: Battery) {
  const label = `Battery ${Math.round(level * 100)}%${charging ? ", charging" : ""}`;
  const Icon = charging
    ? BatteryCharging
    : level > 0.7
      ? BatteryFull
      : level > 0.25
        ? BatteryMedium
        : BatteryLow;
  return <Icon role="img" aria-label={label} />;
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}

function useBattery() {
  const [battery, setBattery] = useState<Battery>();
  useEffect(() => {
    const read = (navigator as { getBattery?: () => Promise<BatteryManager> }).getBattery;
    if (!read) return;
    let manager: BatteryManager | undefined;
    const update = () =>
      manager && setBattery({ level: manager.level, charging: manager.charging });
    read
      .call(navigator)
      .then((m) => {
        manager = m;
        update();
        m.addEventListener("levelchange", update);
        m.addEventListener("chargingchange", update);
      })
      .catch(() => {});
    return () => {
      manager?.removeEventListener("levelchange", update);
      manager?.removeEventListener("chargingchange", update);
    };
  }, []);
  return battery;
}

export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    // Align ticks to the second so the minute changes on time.
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    };
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000));
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}
