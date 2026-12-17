package app.forma.launcher.voice;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** Creates {@link SpeechRecognizer}s, preferring on-device recognition. Use on the main thread. */
final class AndroidRecognizers implements Recognizer.Factory {

    private final Context context;

    AndroidRecognizers(Context context) {
        this.context = context;
    }

    @Override
    public List<Recognizer.Mode> modes() {
        List<Recognizer.Mode> modes = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
            modes.add(Recognizer.Mode.ON_DEVICE);
        }
        if (SpeechRecognizer.isRecognitionAvailable(context)) modes.add(Recognizer.Mode.PREFER_OFFLINE);
        return modes;
    }

    @Override
    public Recognizer create(Recognizer.Mode mode) {
        SpeechRecognizer speech = mode == Recognizer.Mode.ON_DEVICE && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
            ? SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            : SpeechRecognizer.createSpeechRecognizer(context);
        return new Recognizer() {
            @Override
            public void start(Listener listener) {
                speech.setRecognitionListener(new Adapter(listener));
                speech.startListening(intent());
            }

            @Override
            public void destroy() {
                speech.destroy();
            }
        };
    }

    private Intent intent() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag())
            .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.getPackageName());
    }

    private static final class Adapter implements RecognitionListener {

        private final Recognizer.Listener listener;

        Adapter(Recognizer.Listener listener) {
            this.listener = listener;
        }

        @Override
        public void onReadyForSpeech(Bundle params) {
            listener.ready();
        }

        @Override
        public void onEndOfSpeech() {
            listener.end();
        }

        @Override
        public void onError(int error) {
            listener.error(error);
        }

        @Override
        public void onResults(Bundle results) {
            ArrayList<String> texts = results == null ? null : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            listener.results(texts == null ? Collections.emptyList() : texts);
        }

        @Override
        public void onBeginningOfSpeech() {}

        @Override
        public void onRmsChanged(float rmsdB) {
            listener.level(Math.max(0, Math.min(5, Math.round(rmsdB / 2))));
        }

        @Override
        public void onBufferReceived(byte[] buffer) {}

        @Override
        public void onPartialResults(Bundle partialResults) {
            if (partialResults == null) return;
            ArrayList<String> texts = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (texts != null && !texts.isEmpty()) listener.partial(texts.get(0));
        }

        @Override
        public void onEvent(int eventType, Bundle params) {}
    }
}
