package app.forma.launcher.voice;

import java.util.List;
import java.util.Locale;

/** Picks an installed, on-device voice so replies are never synthesised over the network. */
final class LocalVoices {

    static final class Candidate {

        final String name;
        final Locale locale;
        final boolean local;
        final int quality;

        Candidate(String name, Locale locale, boolean local, int quality) {
            this.name = name;
            this.locale = locale;
            this.local = local;
            this.quality = quality;
        }
    }

    private LocalVoices() {}

    /** The best local voice for {@code wanted}'s language, preferring its country, or null. */
    static String choose(List<Candidate> candidates, Locale wanted) {
        Candidate best = null;
        for (Candidate candidate : candidates) {
            if (!candidate.local || !candidate.locale.getLanguage().equals(wanted.getLanguage())) continue;
            if (best == null || better(candidate, best, wanted)) best = candidate;
        }
        return best == null ? null : best.name;
    }

    private static boolean better(Candidate a, Candidate b, Locale wanted) {
        boolean aCountry = a.locale.getCountry().equals(wanted.getCountry());
        boolean bCountry = b.locale.getCountry().equals(wanted.getCountry());
        if (aCountry != bCountry) return aCountry;
        if (a.quality != b.quality) return a.quality > b.quality;
        return a.name.compareTo(b.name) < 0;
    }
}
