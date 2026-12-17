package app.forma.launcher.voice;

import static org.junit.Assert.assertEquals;
import static org.junit.Assume.assumeTrue;

import android.os.Handler;
import android.os.Looper;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.Test;

public class DeviceSpeechTest {

    @Test
    public void offlineEngineCompletesTwoConsecutiveReplies() throws Exception {
        // Opt in with -e playSpeech true on a device provisioned with an offline voice.
        assumeTrue("true".equals(InstrumentationRegistry.getArguments().getString("playSpeech")));
        var instrumentation = InstrumentationRegistry.getInstrumentation();
        var speaker = new AndroidSpeaker(instrumentation.getTargetContext(), new Handler(Looper.getMainLooper()));
        try {
            for (int i = 0; i < 2; i++) {
                var outcome = new CompletableFuture<String>();
                instrumentation.runOnMainSync(() -> speaker.speak("Voice check.", new Speaker.Listener() {
                    @Override
                    public void done() {
                        outcome.complete("done");
                    }

                    @Override
                    public void failed(VoiceError error) {
                        outcome.complete(error.getMessage());
                    }
                }));
                assertEquals("done", outcome.get(15, TimeUnit.SECONDS));
            }
        } finally {
            instrumentation.runOnMainSync(speaker::shutdown);
        }
    }
}
