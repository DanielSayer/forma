package app.forma.launcher.voice;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import java.util.Arrays;
import java.util.Locale;
import org.junit.Test;

public class LocalVoicesTest {

    private static final Locale BRITISH = Locale.UK;

    @Test
    public void neverPicksANetworkOrUninstalledVoiceEvenIfItSoundsBetter() {
        String chosen = LocalVoices.choose(
            Arrays.asList(
                new LocalVoices.Candidate("en-gb-network", BRITISH, false, 500),
                new LocalVoices.Candidate("en-gb-local", BRITISH, true, 300)
            ),
            BRITISH
        );
        assertEquals("en-gb-local", chosen);
    }

    @Test
    public void prefersTheHouseholdsCountryThenQualityThenFallsBackToTheLanguage() {
        LocalVoices.Candidate american = new LocalVoices.Candidate("en-us-high", Locale.US, true, 500);
        LocalVoices.Candidate britishLow = new LocalVoices.Candidate("en-gb-low", BRITISH, true, 200);
        LocalVoices.Candidate britishHigh = new LocalVoices.Candidate("en-gb-high", BRITISH, true, 400);
        LocalVoices.Candidate french = new LocalVoices.Candidate("fr-fr", Locale.FRANCE, true, 500);

        assertEquals("en-gb-high", LocalVoices.choose(Arrays.asList(american, britishLow, french, britishHigh), BRITISH));
        assertEquals("en-us-high", LocalVoices.choose(Arrays.asList(french, american), BRITISH));
    }

    @Test
    public void reportsNoVoiceWhenTheLanguageIsOnlyAvailableOnline() {
        assertNull(
            LocalVoices.choose(
                Arrays.asList(
                    new LocalVoices.Candidate("de-de-network", Locale.GERMANY, false, 500),
                    new LocalVoices.Candidate("en-gb-local", BRITISH, true, 300)
                ),
                Locale.GERMANY
            )
        );
    }
}
