package app.forma.launcher.voice;

import static org.junit.Assert.assertEquals;
import static org.junit.Assume.assumeTrue;

import android.os.Handler;
import android.os.Looper;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.Collections;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;

public class DeviceSpeechTest {

    @Test
    public void offlineEngineCompletesTwoConsecutiveReplies() throws Exception {
        checkReplies(false);
    }

    @Test
    public void repliesSurviveAnInitiallyEmptyVoiceCatalogue() throws Exception {
        checkReplies(true);
    }

    private void checkReplies(boolean initiallyEmpty) throws Exception {
        // Opt in with -e playSpeech true on a device provisioned with an offline voice.
        assumeTrue("true".equals(InstrumentationRegistry.getArguments().getString("playSpeech")));
        var instrumentation = InstrumentationRegistry.getInstrumentation();
        var empty = new AtomicBoolean(initiallyEmpty);
        var speaker = new AndroidSpeaker(
            instrumentation.getTargetContext(),
            new Handler(Looper.getMainLooper()),
            engine -> empty.getAndSet(false) ? Collections.emptySet() : engine.getVoices()
        );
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
