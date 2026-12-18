package app.forma.launcher.sources;

import android.content.Intent;
import android.net.Uri;
import app.forma.launcher.ai.CredentialStore;
import app.forma.launcher.ai.HttpsTransport;
import app.forma.launcher.ai.KeystoreVault;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

@CapacitorPlugin(name = "FormaCoros")
public class FormaCorosPlugin extends Plugin {
    // Keep rotating refresh tokens and disconnects in order.
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private CorosAccount account;

    @Override public void load() {
        account = new CorosAccount(new HttpsTransport(CorosAccount::allowed),
            new CredentialStore(getContext().getNoBackupFilesDir(), new KeystoreVault()));
    }

    @Override protected void handleOnDestroy() {
        account.cancel();
        worker.shutdownNow();
    }

    @PluginMethod public void status(PluginCall call) {
        run(call, () -> new JSObject().put("connected", account.connected()));
    }

    @PluginMethod public void connect(PluginCall call) {
        run(call, () -> {
            account.connect(url -> getContext().startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url))
                .addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
            return new JSObject();
        });
    }

    @PluginMethod public void disconnect(PluginCall call) {
        account.cancel();
        run(call, () -> new JSObject().put("revoked",account.disconnect()));
    }

    @PluginMethod public void runs(PluginCall call) {
        run(call, () -> new JSObject().put("runs",account.runs(call.getString("start"),call.getString("end"))));
    }

    private interface Task { JSObject execute() throws Exception; }

    private void run(PluginCall call, Task task) {
        worker.execute(() -> {
            try { call.resolve(task.execute()); }
            catch (McpReader.Unauthorized error) { call.reject("Connect COROS in Settings to see your runs."); }
            catch (Exception error) { call.reject("Could not complete the COROS request. Check your connection and try again."); }
        });
    }
}
