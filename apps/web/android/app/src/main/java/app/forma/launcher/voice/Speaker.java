package app.forma.launcher.voice;

/** Local text-to-speech. Callbacks arrive on the main thread and never after {@link #stop()}. */
interface Speaker {
    void speak(String text, Listener listener);

    void stop();

    void shutdown();

    interface Listener {
        void done();

        void failed(VoiceError error);
    }
}
