import { generator } from "./generator.ts";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `pnpm dev:bridge` serves here and the Android build sends generation requests here.
const bridgePort = 5173;

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), generator()],
  server: mode === "bridge" ? { port: bridgePort, strictPort: true } : undefined,
  define:
    mode === "android"
      ? { "import.meta.env.VITE_FORMA_BRIDGE": JSON.stringify("http://localhost:" + bridgePort) }
      : {},
}));
