package app.forma.launcher.ai;

import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Bridges the web view to {@link NativeAI}. Credentials enter through the native key dialog or
 * the sign-in callback and never cross into JavaScript; results carry only status and output.
 */
@CapacitorPlugin(name = "FormaAI")
public class FormaAIPlugin extends Plugin {

    private static final long SIGN_IN_TIMEOUT = 5 * 60 * 1000;

    private final ExecutorService work = Executors.newCachedThreadPool();
    private NativeAI ai;

    @Override
    public void load() {
        // The no-backup directory keeps ciphertext out of cloud and device-transfer backups; the
        // Keystore key would not restore elsewhere anyway.
        File directory = new File(getContext().getNoBackupFilesDir(), "forma-ai");
        ai = new NativeAI(new HttpsTransport(), new CredentialStore(directory, new KeystoreVault()), System::currentTimeMillis);
    }

    @Override
    protected void handleOnDestroy() {
        ai.chatgpt.cancel();
        work.shutdownNow();
    }

    @PluginMethod
    public void status(PluginCall call) {
        run(call, () -> call.resolve(object(ai.status())));
    }

    @PluginMethod
    public void connectChatGPT(PluginCall call) {
        run(call, () -> {
            ChatGPT.Attempt attempt = ai.chatgpt.begin();
            work.execute(() -> attempt.await(SIGN_IN_TIMEOUT));
            Intent browser = new Intent(Intent.ACTION_VIEW, Uri.parse(attempt.url)).addCategory(Intent.CATEGORY_BROWSABLE);
            browser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                getContext().startActivity(browser);
            } catch (ActivityNotFoundException e) {
                ai.chatgpt.cancel();
                throw new AIError("Install or enable a web browser to sign in with ChatGPT.");
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void disconnectChatGPT(PluginCall call) {
        run(call, () -> {
            String warning = ai.chatgpt.signOut();
            JSObject result = new JSObject();
            if (warning != null) result.put("error", warning);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void enterApiKey(PluginCall call) {
        getActivity().runOnUiThread(() -> showKeyDialog(call));
    }

    @PluginMethod
    public void removeApiKey(PluginCall call) {
        run(call, () -> {
            ai.removeKey();
            call.resolve();
        });
    }

    @PluginMethod
    public void generate(PluginCall call) {
        String provider = call.getString("provider");
        String model = call.getString("model");
        String payload = call.getString("payload");
        run(call, () -> {
            Responses.Result result = ai.generate(provider, model, payload);
            JSObject out = new JSObject();
            out.put("raw", result.raw);
            out.put("model", result.model);
            if (result.input != null) out.put("input", result.input);
            if (result.output != null) out.put("output", result.output);
            call.resolve(out);
        });
    }

    private void showKeyDialog(PluginCall call) {
        EditText field = new EditText(getActivity());
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setSaveEnabled(false);
        field.setHint("sk-…");
        FrameLayout frame = new FrameLayout(getActivity());
        int margin = Math.round(24 * getActivity().getResources().getDisplayMetrics().density);
        frame.setPadding(margin, 0, margin, 0);
        frame.addView(field);
        AlertDialog dialog = new AlertDialog.Builder(getActivity())
            .setTitle("OpenAI API key")
            .setMessage(
                "Use your own key from platform.openai.com. It is checked with OpenAI, then encrypted on this tablet and never shown again. " +
                "Anyone using this tablet can create apps billed to this key. Remove it in AI settings."
            )
            .setView(frame)
            .setPositiveButton("Save", (d, which) -> {
                String key = field.getText().toString();
                field.setText("");
                run(call, () -> {
                    ai.saveKey(key);
                    call.resolve(new JSObject().put("saved", true));
                });
            })
            .setNegativeButton("Cancel", (d, which) -> call.resolve(new JSObject().put("saved", false)))
            .setOnCancelListener(d -> call.resolve(new JSObject().put("saved", false)))
            .create();
        // Keeps the key out of screenshots, screen recording and the recent-apps preview.
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
    }

    private interface Task {
        void run() throws Exception;
    }

    private void run(PluginCall call, Task task) {
        work.execute(() -> {
            try {
                task.run();
            } catch (Exception e) {
                call.reject(AIError.safe(e));
            }
        });
    }

    private static JSObject object(JSONObject value) throws org.json.JSONException {
        return JSObject.fromJSONObject(value);
    }
}
