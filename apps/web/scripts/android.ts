import { spawnSync } from "node:child_process";
import { join } from "node:path";

// Bundles the UI, copies it into the Android project and, with --apk, builds a debug APK.
const windows = process.platform === "win32";
const root = join(import.meta.dirname, "..");

function run(command: string, args: string[], cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", shell: windows });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const android = join(root, "android");
const gradle = join(android, windows ? "gradlew.bat" : "gradlew");
if (process.argv.includes("--unit")) {
  run(gradle, ["testDebugUnitTest"], android);
  process.exit(0);
}
run("pnpm", ["exec", "vite", "build", "--mode", "android"]);
run("pnpm", ["exec", "cap", "sync", "android"]);
if (process.argv.includes("--apk")) {
  run(gradle, ["assembleDebug"], android);
  console.log("\nAPK: " + join(root, "android/app/build/outputs/apk/debug/app-debug.apk"));
}
if (process.argv.includes("--device")) {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const adb = sdk ? join(sdk, "platform-tools", windows ? "adb.exe" : "adb") : "adb";
  run(gradle, ["assembleDebug", "assembleDebugAndroidTest"], android);
  // Install in place. Gradle's connected test task removes the launcher after the run.
  for (const path of ["debug/app-debug.apk", "androidTest/debug/app-debug-androidTest.apk"]) {
    const install = spawnSync(
      adb,
      ["install", "-r", join(android, "app/build/outputs/apk", path)],
      { stdio: "inherit" },
    );
    if (install.status !== 0) process.exit(1);
  }
  const result = spawnSync(
    adb,
    [
      "shell",
      "am",
      "instrument",
      "-w",
      "app.forma.launcher.test/androidx.test.runner.AndroidJUnitRunner",
    ],
    { encoding: "utf8" },
  );
  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.status !== 0 || !result.stdout.includes("OK (")) process.exit(1);
}
