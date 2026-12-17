package app.forma.launcher.voice;

import java.util.ArrayList;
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

    private final List<Candidate> remaining;
    private final Locale wanted;
    private final String lastWorking;

    LocalVoices(List<Candidate> candidates, Locale wanted, String lastWorking) {
        this.remaining = new ArrayList<>(candidates);
        remaining.removeIf(candidate -> !candidate.local || !candidate.locale.getLanguage().equals(wanted.getLanguage()));
        this.lastWorking = lastWorking;
        this.wanted = wanted;
    }

    boolean isEmpty() {
        return remaining.isEmpty();
    }

    /** Only reuse a previous success if it is still installed and local. */
    String next() {
        Candidate best = null;
        for (Candidate candidate : remaining) {
            if (candidate.name.equals(lastWorking)) {
                best = candidate;
                break;
            }
            if (best == null || better(candidate, best, wanted)) best = candidate;
        }
        if (best == null) return null;
        remaining.remove(best);
        return best.name;
    }

    static String choose(List<Candidate> candidates, Locale wanted) {
        return new LocalVoices(candidates, wanted, null).next();
    }

    private static boolean better(Candidate a, Candidate b, Locale wanted) {
        boolean aCountry = a.locale.getCountry().equals(wanted.getCountry());
        boolean bCountry = b.locale.getCountry().equals(wanted.getCountry());
        if (aCountry != bCountry) return aCountry;
        if (a.quality != b.quality) return a.quality > b.quality;
        return a.name.compareTo(b.name) < 0;
    }
}
