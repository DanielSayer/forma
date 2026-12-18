package app.forma.launcher;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import app.forma.launcher.ai.FormaAIPlugin;
import app.forma.launcher.voice.FormaVoicePlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FormaAIPlugin.class);
        registerPlugin(app.forma.launcher.sources.FormaCorosPlugin.class);
        registerPlugin(FormaVoicePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // As the Home app, finishing on Back would only make Android relaunch Forma.
        getOnBackPressedDispatcher().addCallback(
            this,
            new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    showHome();
                }
            }
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // Forma draws its own status bar. Android's bars return after other apps, dialogs and
        // edge swipes, so hide them again whenever Forma regains focus.
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(
            getWindow(),
            getWindow().getDecorView()
        );
        bars.setSystemBarsBehavior(
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        );
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.hasCategory(Intent.CATEGORY_HOME)) showHome();
    }

    private void showHome() {
        if (bridge != null) bridge.triggerWindowJSEvent("forma:home");
    }
}
