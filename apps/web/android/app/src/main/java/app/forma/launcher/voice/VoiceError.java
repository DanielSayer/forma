package app.forma.launcher.voice;

import android.speech.SpeechRecognizer;

/** A voice failure with a stable code for the web view and a message the household can act on. */
public final class VoiceError extends Exception {

    public static final String CANCELLED = "cancelled";
    public static final String PERMISSION = "permission";
    public static final String UNAVAILABLE = "unavailable";
    public static final String LANGUAGE = "language";
    public static final String NO_MATCH = "no-match";
    public static final String NETWORK = "network";
    public static final String AUDIO = "audio";
    public static final String BUSY = "busy";
    public static final String INVALID = "invalid";
    public static final String FAILED = "failed";

    public final String code;

    public VoiceError(String code, String message) {
        super(message);
        this.code = code;
    }

    static VoiceError cancelled() {
        return new VoiceError(CANCELLED, "Cancelled.");
    }

    public static VoiceError permission() {
        return new VoiceError(
            PERMISSION,
            "Forma needs the microphone to hear you. Allow it in Android Settings > Apps > Forma > Permissions."
        );
    }

    static VoiceError noRecognizer() {
        return new VoiceError(
            UNAVAILABLE,
            "Speech recognition isn't available on this device. Install or enable a speech recognition service."
        );
    }

    static VoiceError recognition(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return permission();
            case SpeechRecognizer.ERROR_NO_MATCH:
                return new VoiceError(NO_MATCH, "I didn't catch that. Try again.");
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return new VoiceError(NO_MATCH, "I didn't hear anything. Try again closer to the microphone.");
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return new VoiceError(
                    NETWORK,
                    "Speech recognition needs a connection. Check Wi-Fi, or download offline speech for your language in Android settings."
                );
            case SpeechRecognizer.ERROR_AUDIO:
                return new VoiceError(AUDIO, "The microphone couldn't record. Close other apps using it and try again.");
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
            case SpeechRecognizer.ERROR_TOO_MANY_REQUESTS:
                return new VoiceError(BUSY, "Speech recognition is busy. Wait a moment and try again.");
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
                return new VoiceError(
                    LANGUAGE,
                    "Speech recognition can't use your language yet. Download it in Android speech settings."
                );
            default:
                return new VoiceError(FAILED, "Speech recognition stopped unexpectedly. Try again.");
        }
    }

    /** Errors meaning this recognizer can't serve the request at all, so another one may. */
    static boolean recognizerUnusable(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
            case SpeechRecognizer.ERROR_SERVER:
            case SpeechRecognizer.ERROR_SERVER_DISCONNECTED:
            case SpeechRecognizer.ERROR_CANNOT_CHECK_SUPPORT:
                return true;
            default:
                return false;
        }
    }
}
