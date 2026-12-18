import { coros } from "./server/coros.ts";
import { generator } from "./generator.ts";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// coros() must precede generator(), whose /api middleware rejects unknown routes.
export default defineConfig({ plugins: [react(), tailwindcss(), coros(), generator()] });
