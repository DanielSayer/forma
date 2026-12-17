package app.forma.launcher.voice;

import android.speech.SpeechRecognizer;
import java.util.List;

/**
 * Push-to-talk listening and spoken replies. Call only on the main thread. A new request cancels
 * any outstanding one, so the microphone never records Forma's own speech.
 */
public final class Voice {

    public interface Events {
        void state(String state, String text, int level);
    }

    public interface Callback<T> {
        void resolve(T value);

        void reject(VoiceError error);
    }

    private final Recognizer.Factory recognizers;
    private final Speaker speaker;
    private final Events events;
    private Attempt listening;
    private Speaking speaking;

    Voice(Recognizer.Factory recognizers, Speaker speaker, Events events) {
        this.recognizers = recognizers;
        this.speaker = speaker;
        this.events = events;
    }

    public void listen(Callback<String> callback) {
        cancel();
        List<Recognizer.Mode> modes = recognizers.modes();
        if (modes.isEmpty()) {
            callback.reject(VoiceError.noRecognizer());
            return;
        }
        start(modes, 0, callback);
    }

    public void speak(String text, Callback<Void> callback) {
        if (text == null || text.trim().isEmpty()) {
            callback.reject(new VoiceError(VoiceError.INVALID, "Nothing to say."));
            return;
        }
        cancel();
        speaking = new Speaking(callback);
        speaker.speak(text.trim(), speaking);
    }

    public void cancel() {
        if (listening != null) listening.finish(null, VoiceError.cancelled());
        if (speaking != null) {
            Speaking stopped = speaking;
            speaking = null;
            speaker.stop();
            stopped.callback.reject(VoiceError.cancelled());
        }
    }

    public void destroy() {
        cancel();
        speaker.shutdown();
    }

    private void start(List<Recognizer.Mode> modes, int index, Callback<String> callback) {
        Attempt attempt = new Attempt(modes, index, callback);
        listening = attempt;
        try {
            attempt.recognizer = recognizers.create(modes.get(index));
            attempt.recognizer.start(attempt);
        } catch (RuntimeException e) {
            attempt.finish(null, VoiceError.recognition(-1));
        }
    }

    private final class Attempt implements Recognizer.Listener {

        final List<Recognizer.Mode> modes;
        final int index;
        final Callback<String> callback;
        Recognizer recognizer;
        boolean heardSpeech;
        boolean processing;
        String preview = "";
        int level;

        Attempt(List<Recognizer.Mode> modes, int index, Callback<String> callback) {
            this.modes = modes;
            this.index = index;
            this.callback = callback;
        }

        @Override
        public void ready() {
            if (listening == this && !processing) events.state("listening", preview, level);
        }

        @Override
        public void partial(String text) {
            if (listening != this || processing || text == null || text.trim().isEmpty()) return;
            heardSpeech = true;
            preview = text.trim();
            ready();
        }

        @Override
        public void level(int value) {
            if (level == value) return;
            level = value;
            ready();
        }

        @Override
        public void end() {
            if (listening != this) return;
            heardSpeech = true;
            processing = true;
            events.state("processing", preview, 0);
        }

        @Override
        public void results(List<String> texts) {
            if (listening != this) return;
            for (String text : texts) {
                if (text != null && !text.trim().isEmpty()) {
                    finish(text.trim(), null);
                    return;
                }
            }
            finish(null, VoiceError.recognition(SpeechRecognizer.ERROR_NO_MATCH));
        }

        @Override
        public void error(int code) {
            if (listening != this) return;
            // Falling back after the person finished speaking would make them repeat themselves.
            boolean fallback = !heardSpeech && index + 1 < modes.size() && VoiceError.recognizerUnusable(code);
            if (!fallback) {
                finish(null, VoiceError.recognition(code));
                return;
            }
            release();
            start(modes, index + 1, callback);
        }

        void finish(String text, VoiceError error) {
            listening = null;
            release();
            if (error == null) callback.resolve(text);
            else callback.reject(error);
        }

        private void release() {
            if (recognizer != null) recognizer.destroy();
            recognizer = null;
        }
    }

    private final class Speaking implements Speaker.Listener {

        final Callback<Void> callback;

        Speaking(Callback<Void> callback) {
            this.callback = callback;
        }

        @Override
        public void done() {
            if (speaking != this) return;
            speaking = null;
            callback.resolve(null);
        }

        @Override
        public void failed(VoiceError error) {
            if (speaking != this) return;
            speaking = null;
            callback.reject(error);
        }
    }
}
