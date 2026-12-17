package app.forma.launcher.voice;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.speech.SpeechRecognizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class VoiceTest {

    private final FakeRecognizers recognizers = new FakeRecognizers();
    private final FakeSpeaker speaker = new FakeSpeaker();
    private final List<String> states = new ArrayList<>();
    private final List<String> previews = new ArrayList<>();
    private final Voice voice = new Voice(recognizers, speaker, (state, text, level) -> {
        states.add(state);
        previews.add(text + ":" + level);
    });

    @Test
    public void previewsAreReplacedAndStopAtEndOrCancellation() {
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);
        Recognizer.Listener mic = recognizers.latest().listener;
        mic.level(3);
        mic.partial(" Give Sarah ");
        mic.partial("Give Sarah five");
        mic.end();
        mic.level(2);
        mic.partial("late");
        assertTrue(heard.pending());
        voice.cancel();
        mic.partial("cancelled");
        assertEquals(Arrays.asList(":3", "Give Sarah:3", "Give Sarah five:3", "Give Sarah five:0"), previews);
    }

    @Test
    public void listeningReportsStatesAndResolvesOnlyTheFinalTranscript() {
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);
        FakeRecognizer recognizer = recognizers.latest();
        assertEquals(Recognizer.Mode.ON_DEVICE, recognizer.mode);

        recognizer.listener.ready();
        assertEquals(Arrays.asList("listening"), states);
        assertTrue(heard.pending());

        recognizer.listener.end();
        recognizer.listener.results(Arrays.asList("  ", " Give Sarah five points "));
        assertEquals(Arrays.asList("listening", "processing"), states);
        assertEquals("Give Sarah five points", heard.value);
        assertTrue(recognizer.destroyed);
    }

    @Test
    public void unusableOnDeviceRecognitionFallsBackToTheOfflinePreferringService() {
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);
        FakeRecognizer onDevice = recognizers.latest();
        onDevice.listener.error(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE);

        assertTrue(onDevice.destroyed);
        assertTrue(heard.pending());
        FakeRecognizer fallback = recognizers.latest();
        assertEquals(Recognizer.Mode.PREFER_OFFLINE, fallback.mode);
        fallback.listener.ready();
        fallback.listener.results(Collections.singletonList("Has the dog eaten?"));
        assertEquals("Has the dog eaten?", heard.value);
    }

    @Test
    public void failuresThePersonCanFixAreReportedInsteadOfRetried() {
        Outcome<String> quiet = new Outcome<>();
        voice.listen(quiet);
        recognizers.latest().listener.error(SpeechRecognizer.ERROR_NO_MATCH);
        assertEquals(VoiceError.NO_MATCH, quiet.error.code);
        assertEquals(1, recognizers.created.size());

        // After speech ended, a fallback would silently ask the person to repeat everything.
        Outcome<String> lost = new Outcome<>();
        voice.listen(lost);
        recognizers.latest().listener.end();
        recognizers.latest().listener.error(SpeechRecognizer.ERROR_SERVER);
        assertEquals(VoiceError.FAILED, lost.error.code);
        assertEquals(2, recognizers.created.size());

        Outcome<String> denied = new Outcome<>();
        voice.listen(denied);
        recognizers.latest().listener.error(SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS);
        assertEquals(VoiceError.PERMISSION, denied.error.code);
        assertTrue(denied.error.getMessage().contains("Settings"));
    }

    @Test
    public void exhaustingEveryRecognizerExplainsTheLanguageProblem() {
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);
        recognizers.latest().listener.error(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE);
        recognizers.latest().listener.error(SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED);

        assertEquals(VoiceError.LANGUAGE, heard.error.code);
        assertEquals(2, recognizers.created.size());
    }

    @Test
    public void aDeviceWithoutRecognitionRejectsWithoutTouchingTheMicrophone() {
        recognizers.modes.clear();
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);

        assertEquals(VoiceError.UNAVAILABLE, heard.error.code);
        assertTrue(recognizers.created.isEmpty());
    }

    @Test
    public void cancelAbortsListeningAndSpeechAndIgnoresLateCallbacks() {
        Outcome<Void> said = new Outcome<>();
        voice.speak("Sarah leads by four", said);
        voice.cancel();
        assertEquals(VoiceError.CANCELLED, said.error.code);
        assertEquals(1, speaker.stops);

        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);
        FakeRecognizer recognizer = recognizers.latest();
        voice.cancel();
        assertEquals(VoiceError.CANCELLED, heard.error.code);
        assertTrue(recognizer.destroyed);

        recognizer.listener.ready();
        recognizer.listener.results(Collections.singletonList("late"));
        speaker.listener.done();
        assertTrue(states.isEmpty());
        assertEquals(1, heard.settlements);
        assertEquals(1, said.settlements);
    }

    @Test
    public void listeningStopsSpeechSoTheMicrophoneNeverHearsForma() {
        Outcome<Void> said = new Outcome<>();
        voice.speak("The dog was fed at eight", said);
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);

        assertEquals(VoiceError.CANCELLED, said.error.code);
        assertEquals(1, speaker.stops);
        assertTrue(heard.pending());

        voice.speak("Okay", new Outcome<>());
        assertEquals(VoiceError.CANCELLED, heard.error.code);
        assertTrue(recognizers.latest().destroyed);
    }

    @Test
    public void speakingResolvesWhenFinishedAndReportsEngineFailures() {
        Outcome<Void> said = new Outcome<>();
        voice.speak("  Sarah has six points ", said);
        assertEquals("Sarah has six points", speaker.text);
        assertTrue(said.pending());
        speaker.listener.done();
        assertEquals(1, said.settlements);
        assertNull(said.error);

        Outcome<Void> failed = new Outcome<>();
        voice.speak("Hello", failed);
        speaker.listener.failed(new VoiceError(VoiceError.LANGUAGE, "No offline voice for English."));
        assertEquals(VoiceError.LANGUAGE, failed.error.code);

        Outcome<Void> blank = new Outcome<>();
        voice.speak("  ", blank);
        assertEquals(VoiceError.INVALID, blank.error.code);
        assertEquals(2, speaker.spoken);
    }

    @Test
    public void destroyReleasesTheMicrophoneAndSpeechEngine() {
        Outcome<String> heard = new Outcome<>();
        voice.listen(heard);
        voice.destroy();

        assertEquals(VoiceError.CANCELLED, heard.error.code);
        assertTrue(recognizers.latest().destroyed);
        assertTrue(speaker.shutDown);
    }

    private static final class Outcome<T> implements Voice.Callback<T> {

        T value;
        VoiceError error;
        int settlements;

        boolean pending() {
            return settlements == 0;
        }

        @Override
        public void resolve(T value) {
            this.value = value;
            settlements++;
        }

        @Override
        public void reject(VoiceError error) {
            this.error = error;
            settlements++;
        }
    }

    private static final class FakeRecognizer implements Recognizer {

        final Mode mode;
        Listener listener;
        boolean destroyed;

        FakeRecognizer(Mode mode) {
            this.mode = mode;
        }

        @Override
        public void start(Listener listener) {
            this.listener = listener;
        }

        @Override
        public void destroy() {
            destroyed = true;
        }
    }

    private static final class FakeRecognizers implements Recognizer.Factory {

        final List<Recognizer.Mode> modes = new ArrayList<>(Arrays.asList(Recognizer.Mode.ON_DEVICE, Recognizer.Mode.PREFER_OFFLINE));
        final List<FakeRecognizer> created = new ArrayList<>();

        FakeRecognizer latest() {
            return created.get(created.size() - 1);
        }

        @Override
        public List<Recognizer.Mode> modes() {
            return modes;
        }

        @Override
        public Recognizer create(Recognizer.Mode mode) {
            FakeRecognizer recognizer = new FakeRecognizer(mode);
            created.add(recognizer);
            return recognizer;
        }
    }

    private static final class FakeSpeaker implements Speaker {

        String text;
        Listener listener;
        int spoken;
        int stops;
        boolean shutDown;

        @Override
        public void speak(String text, Listener listener) {
            this.text = text;
            this.listener = listener;
            spoken++;
        }

        @Override
        public void stop() {
            stops++;
        }

        @Override
        public void shutdown() {
            shutDown = true;
        }
    }
}
