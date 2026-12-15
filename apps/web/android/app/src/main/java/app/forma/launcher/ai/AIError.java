package app.forma.launcher.ai;

/** A failure whose message is safe to show: it never contains credentials or server text. */
public final class AIError extends Exception {

    public AIError(String message) {
        super(message);
    }

    public static String safe(Throwable error) {
        return error instanceof AIError ? error.getMessage() : "OpenAI request failed. Check your connection and try again.";
    }
}
