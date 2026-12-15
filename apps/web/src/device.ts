import { Capacitor } from "@capacitor/core";

/** True in the bundled Android app, which calls OpenAI itself instead of a development server. */
export const onDevice = Capacitor.isNativePlatform();

export function apiUrl(path: string): string {
  return "/api/" + path;
}

export const unreachable = "Cannot reach Forma. Start the development server and try again.";

/** The Android launcher fires this when Home or Back is pressed while Forma is in front. */
export const homeEvent = "forma:home";
