package app.forma.launcher.voice;

import android.Manifest;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Bridges the web view to {@link Voice}. Rejections carry a {@link VoiceError} code. */
@CapacitorPlugin(name = "FormaVoice", permissions = @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = FormaVoicePlugin.MICROPHONE))
public class FormaVoicePlugin extends Plugin {

    static final String MICROPHONE = "microphone";

    private final Handler main = new Handler(Looper.getMainLooper());
    private Voice voice;
    private volatile PluginCall awaitingPermission;

    @Override
    public void load() {
        voice = new Voice(
            new AndroidRecognizers(getContext()),
            new AndroidSpeaker(getContext(), main),
            (state, text, level) -> notifyListeners("state", new JSObject().put("state", state).put("text", text).put("level", level))
        );
    }

    @PluginMethod
    public void listen(PluginCall call) {
        if (getPermissionState(MICROPHONE) != PermissionState.GRANTED) {
            awaitingPermission = call;
            requestPermissionForAlias(MICROPHONE, call, "microphoneAnswered");
            return;
        }
        startListening(call);
    }

    @PermissionCallback
    private void microphoneAnswered(PluginCall call) {
        if (awaitingPermission != call) {
            reject(call, VoiceError.cancelled());
            return;
        }
        awaitingPermission = null;
        if (getPermissionState(MICROPHONE) == PermissionState.GRANTED) startListening(call);
        else reject(call, VoiceError.permission());
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text");
        onMain(() -> voice.speak(text, callback(call, value -> new JSObject())));
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        awaitingPermission = null;
        onMain(() -> {
            voice.cancel();
            call.resolve();
        });
    }

    // The microphone must not stay open, nor Forma keep talking, once another app is in front.
    @Override
    protected void handleOnPause() {
        onMain(voice::cancel);
    }

    @Override
    protected void handleOnDestroy() {
        onMain(voice::destroy);
    }

    private void startListening(PluginCall call) {
        onMain(() -> voice.listen(callback(call, text -> new JSObject().put("text", text))));
    }

    private interface Result<T> {
        JSObject toJS(T value);
    }

    private static <T> Voice.Callback<T> callback(PluginCall call, Result<T> result) {
        return new Voice.Callback<T>() {
            @Override
            public void resolve(T value) {
                call.resolve(result.toJS(value));
            }

            @Override
            public void reject(VoiceError error) {
                FormaVoicePlugin.reject(call, error);
            }
        };
    }

    private static void reject(PluginCall call, VoiceError error) {
        call.reject(error.getMessage(), error.code);
    }

    private void onMain(Runnable task) {
        if (Looper.myLooper() == Looper.getMainLooper()) task.run();
        else main.post(task);
    }
}
