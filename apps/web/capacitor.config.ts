import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.forma.launcher",
  appName: "Forma",
  webDir: "dist",
  // Capacitor otherwise writes prompts and household definitions to logcat in debug builds.
  loggingBehavior: "none",
  server: { androidScheme: "http" },
  plugins: {
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover" },
  },
};

export default config;
