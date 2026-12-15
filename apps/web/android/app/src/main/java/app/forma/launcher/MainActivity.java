package app.forma.launcher;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import app.forma.launcher.ai.FormaAIPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(FormaAIPlugin.class);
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
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.hasCategory(Intent.CATEGORY_HOME)) showHome();
    }

    private void showHome() {
        if (bridge != null) bridge.triggerWindowJSEvent("forma:home");
    }
}
