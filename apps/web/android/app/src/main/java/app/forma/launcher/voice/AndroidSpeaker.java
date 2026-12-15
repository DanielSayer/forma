package app.forma.launcher.voice;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Handler;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/** {@link Speaker} backed by the device's text-to-speech engine, restricted to local voices. */
final class AndroidSpeaker implements Speaker {

    private static final String TEXT_TO_SPEECH_SETTINGS = "Android Settings > Accessibility > Text-to-speech output";

    private final Context context;
    private final Handler main;
    private TextToSpeech tts;
    private boolean ready;
    private int generation;
    private String pendingText;
    private Listener pending;
    private String utterance;
    private Listener current;

    AndroidSpeaker(Context context, Handler main) {
        this.context = context.getApplicationContext();
        this.main = main;
    }

    @Override
    public void speak(String text, Listener listener) {
        if (ready) {
            say(text, listener);
            return;
        }
        pendingText = text;
        pending = listener;
        if (tts != null) return;
        int started = ++generation;
        // The engine binds asynchronously; a generation check drops callbacks from an engine
        // that was shut down before it finished starting.
        tts = new TextToSpeech(context, status -> main.post(() -> {
            if (started == generation) initialized(status);
        }));
    }

    @Override
    public void stop() {
        pending = null;
        pendingText = null;
        current = null;
        utterance = null;
        if (ready) tts.stop();
    }

    @Override
    public void shutdown() {
        stop();
        generation++;
        ready = false;
        if (tts != null) tts.shutdown();
        tts = null;
    }

    private void initialized(int status) {
        Listener waiting = pending;
        String text = pendingText;
        pending = null;
        pendingText = null;
        if (status != TextToSpeech.SUCCESS) {
            // Release the failed engine so the next request retries, e.g. after one is installed.
            shutdown();
            if (waiting != null) {
                waiting.failed(
                    new VoiceError(
                        VoiceError.UNAVAILABLE,
                        "Text-to-speech isn't available. Install or enable a speech engine in " + TEXT_TO_SPEECH_SETTINGS + "."
                    )
                );
            }
            return;
        }
        ready = true;
        tts.setAudioAttributes(
            new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ASSISTANT)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build()
        );
        tts.setOnUtteranceProgressListener(new Progress());
        if (waiting != null) say(text, waiting);
    }

    private void say(String text, Listener listener) {
        if (text.length() > TextToSpeech.getMaxSpeechInputLength()) {
            listener.failed(new VoiceError(VoiceError.INVALID, "That reply is too long to read aloud."));
            return;
        }
        android.speech.tts.Voice voice = localVoice(Locale.getDefault());
        if (voice == null) {
            listener.failed(
                new VoiceError(
                    VoiceError.LANGUAGE,
                    "No offline voice for " + Locale.getDefault().getDisplayLanguage() + ". Install one in " + TEXT_TO_SPEECH_SETTINGS + "."
                )
            );
            return;
        }
        if (tts.setVoice(voice) != TextToSpeech.SUCCESS) {
            listener.failed(speechFailed());
            return;
        }
        String id = UUID.randomUUID().toString();
        utterance = id;
        current = listener;
        if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.ERROR) finish(id, speechFailed());
    }

    private android.speech.tts.Voice localVoice(Locale wanted) {
        Set<android.speech.tts.Voice> voices = tts.getVoices();
        if (voices == null) return null;
        List<LocalVoices.Candidate> candidates = new ArrayList<>();
        for (android.speech.tts.Voice voice : voices) {
            boolean local =
                !voice.isNetworkConnectionRequired() && !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
            candidates.add(new LocalVoices.Candidate(voice.getName(), voice.getLocale(), local, voice.getQuality()));
        }
        String name = LocalVoices.choose(candidates, wanted);
        for (android.speech.tts.Voice voice : voices) if (voice.getName().equals(name)) return voice;
        return null;
    }

    private void finish(String id, VoiceError error) {
        if (!id.equals(utterance)) return;
        Listener listener = current;
        utterance = null;
        current = null;
        if (error == null) listener.done();
        else listener.failed(error);
    }

    private static VoiceError speechFailed() {
        return new VoiceError(VoiceError.FAILED, "Forma couldn't read that aloud. Try again.");
    }

    private final class Progress extends UtteranceProgressListener {

        @Override
        public void onStart(String id) {}

        @Override
        public void onDone(String id) {
            main.post(() -> finish(id, null));
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onError(String id) {
            main.post(() -> finish(id, speechFailed()));
        }

        @Override
        public void onError(String id, int code) {
            main.post(() -> finish(id, speechFailed()));
        }
    }
}
