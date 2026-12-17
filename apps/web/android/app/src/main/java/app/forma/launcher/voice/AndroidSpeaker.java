package app.forma.launcher.voice;

import android.content.Context;
import android.media.AudioAttributes;
import android.os.Handler;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;

/** {@link Speaker} backed by the device's text-to-speech engine, restricted to local voices. */
final class AndroidSpeaker implements Speaker {

    private static final String TEXT_TO_SPEECH_SETTINGS = "Android Settings > Accessibility > Text-to-speech output";

    private final Context context;
    private final Handler main;
    private final Function<TextToSpeech, Set<android.speech.tts.Voice>> catalogue;
    private TextToSpeech tts;
    private boolean ready;
    private int generation;
    private String pendingText;
    private Listener pending;
    private String utterance;
    private Listener current;
    private boolean startedSpeaking;
    private Runnable retry;
    private Runnable refresh;
    private String selected;
    private String lastWorking;

    AndroidSpeaker(Context context, Handler main) {
        this(context, main, TextToSpeech::getVoices);
    }

    AndroidSpeaker(Context context, Handler main, Function<TextToSpeech, Set<android.speech.tts.Voice>> catalogue) {
        this.context = context.getApplicationContext();
        this.main = main;
        this.catalogue = catalogue;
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
        if (refresh != null) main.removeCallbacks(refresh);
        refresh = null;
        pending = null;
        pendingText = null;
        current = null;
        retry = null;
        utterance = null;
        if (ready) tts.stop();
    }

    @Override
    public void shutdown() {
        stop();
        generation++;
        ready = false;
        lastWorking = null;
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
        findVoice(text, listener, true);
    }

    private void findVoice(String text, Listener listener, boolean allowRefresh) {
        Set<android.speech.tts.Voice> voices = catalogue.apply(tts);
        Map<String, android.speech.tts.Voice> installed = new HashMap<>();
        List<LocalVoices.Candidate> candidates = new ArrayList<>();
        if (voices != null) {
            for (android.speech.tts.Voice voice : voices) {
                boolean local = !voice.isNetworkConnectionRequired()
                    && !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
                installed.put(voice.getName(), voice);
                candidates.add(new LocalVoices.Candidate(voice.getName(), voice.getLocale(), local, voice.getQuality()));
            }
        }
        LocalVoices choices = new LocalVoices(candidates, Locale.getDefault(), lastWorking);
        // Google TTS can finish binding while it is still refreshing installed voice data.
        if (allowRefresh && choices.isEmpty()) {
            refresh = () -> {
                refresh = null;
                findVoice(text, listener, false);
            };
            main.postDelayed(refresh, 1000);
            return;
        }
        playNext(text, listener, installed, choices);
    }

    private void playNext(String text, Listener listener, Map<String, android.speech.tts.Voice> installed, LocalVoices choices) {
        String name;
        while ((name = choices.next()) != null) {
            if (tts.setVoice(installed.get(name)) != TextToSpeech.SUCCESS) continue;
            String id = UUID.randomUUID().toString();
            if (tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.ERROR) continue;
            selected = name;
            utterance = id;
            current = listener;
            startedSpeaking = false;
            retry = () -> playNext(text, listener, installed, choices);
            return;
        }
        listener.failed(voiceUnavailable());
    }

    private void tryAlternate(String id) {
        if (!id.equals(utterance)) return;
        // Never replay a reply that may already have been heard.
        if (startedSpeaking) {
            finish(id, speechFailed());
            return;
        }
        utterance = null;
        current = null;
        Runnable alternate = retry;
        retry = null;
        alternate.run();
    }

    private static VoiceError voiceUnavailable() {
        return new VoiceError(
            VoiceError.LANGUAGE,
            "Android couldn't play an offline " + Locale.getDefault().getDisplayLanguage()
                + " voice. Install or update voice data in " + TEXT_TO_SPEECH_SETTINGS + "."
        );
    }

    private void finish(String id, VoiceError error) {
        if (!id.equals(utterance)) return;
        Listener listener = current;
        utterance = null;
        current = null;
        retry = null;
        if (error == null) {
            lastWorking = selected;
            listener.done();
        } else listener.failed(error);
    }

    private static VoiceError speechFailed() {
        return new VoiceError(VoiceError.FAILED, "Forma couldn't read that aloud. Try again.");
    }

    private final class Progress extends UtteranceProgressListener {

        @Override
        public void onStart(String id) {
            main.post(() -> {
                if (id.equals(utterance)) startedSpeaking = true;
            });
        }

        @Override
        public void onDone(String id) {
            main.post(() -> finish(id, null));
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onError(String id) {
            main.post(() -> tryAlternate(id));
        }

        @Override
        public void onError(String id, int code) {
            main.post(() -> tryAlternate(id));
        }
    }
}
