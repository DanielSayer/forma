package app.forma.launcher;

import static org.junit.Assert.assertEquals;
import androidx.test.core.app.ActivityScenario;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public class LauncherTest {
    @Test public void installedLauncherRendersHomeAndCanReadNativeSourceStatus() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            String result = "";
            long deadline = System.currentTimeMillis() + 20000;
            while (System.currentTimeMillis() < deadline) {
                CompletableFuture<String> value = new CompletableFuture<>();
                scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript("""
                    (() => {
                      if (!document.querySelector('[aria-label="Prompt"]')) return "loading";
                      if (window.sourceTest) return window.sourceTest;
                      window.sourceTest = "waiting";
                      window.Capacitor.Plugins.FormaCoros.status().then(
                        status => window.sourceTest = typeof status.connected,
                        () => window.sourceTest = "unavailable"
                      );
                      return "waiting";
                    })()
                    """, value::complete));
                result = value.get(3, TimeUnit.SECONDS);
                if ("\"boolean\"".equals(result)) break;
                Thread.sleep(250);
            }
            assertEquals("\"boolean\"", result);
        }
    }
}
