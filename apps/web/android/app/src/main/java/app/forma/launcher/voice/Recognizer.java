package app.forma.launcher.voice;

import java.util.List;

/** One speech recognition session. Callbacks arrive on the main thread. */
interface Recognizer {
    void start(Listener listener);

    /** Aborts any recognition in progress and releases the service. */
    void destroy();

    enum Mode {
        /** Android 12+ on-device recognizer; audio never leaves the device. */
        ON_DEVICE,
        /** The default recognition service, asked to prefer offline recognition. */
        PREFER_OFFLINE,
    }

    interface Factory {
        /** Usable modes, most private first. */
        List<Mode> modes();

        Recognizer create(Mode mode);
    }

    interface Listener {
        void ready();

        void partial(String text);

        void level(int level);

        void end();

        void results(List<String> texts);

        void error(int code);
    }
}
