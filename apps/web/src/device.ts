/**
 * Set only by the Android build (`vite build --mode android`). The bundled UI then sends
 * generation requests to a development server on the host, forwarded with `adb reverse`.
 */
const bridge: string | undefined = import.meta.env.VITE_FORMA_BRIDGE;

export function apiUrl(path: string): string {
  return (bridge ?? "") + "/api/" + path;
}

export const unreachable = bridge
  ? "Can't reach the Forma development bridge at " +
    bridge +
    ". Creating and editing apps needs it in this debug build. Your apps, widgets, actions and questions still work offline."
  : "Cannot reach Forma. Start the development server and try again.";

export const providerNote = bridge
  ? " On this device, creating and editing go through the development bridge on your computer."
  : "";

/** The Android launcher fires this when Home or Back is pressed while Forma is in front. */
export const homeEvent = "forma:home";
