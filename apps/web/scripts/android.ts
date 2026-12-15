import { spawnSync } from "node:child_process";
import { join } from "node:path";

// Bundles the UI, copies it into the Android project and, with --apk, builds a debug APK.
const windows = process.platform === "win32";
const root = join(import.meta.dirname, "..");

function run(command: string, args: string[], cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: windows });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("pnpm", ["exec", "vite", "build", "--mode", "android"]);
run("pnpm", ["exec", "cap", "sync", "android"]);
if (process.argv.includes("--apk")) {
  const android = join(root, "android");
  run(join(android, windows ? "gradlew.bat" : "gradlew"), ["assembleDebug"], android);
  console.log("\nAPK: " + join(root, "android/app/build/outputs/apk/debug/app-debug.apk"));
}
