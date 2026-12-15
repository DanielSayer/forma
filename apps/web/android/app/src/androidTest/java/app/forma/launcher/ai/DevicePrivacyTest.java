package app.forma.launcher.ai;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.fail;

import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.CapConfig;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import org.junit.Test;

public class DevicePrivacyTest {
    @Test
    public void bundledAppDisablesLoggingOfPluginArguments() {
        var context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertFalse(CapConfig.loadDefault(context).isLoggingEnabled());
    }

    @Test
    public void keystoreReopensRecordsOnlyUnderTheirOriginalName() throws Exception {
        byte[] name = "test-plan".getBytes(StandardCharsets.UTF_8);
        byte[] value = "test credential".getBytes(StandardCharsets.UTF_8);
        byte[] sealed = new KeystoreVault().seal(value, name);
        assertFalse(Arrays.equals(value, sealed));
        KeystoreVault reopened = new KeystoreVault();
        assertArrayEquals(value, reopened.open(sealed, name));
        try {
            reopened.open(sealed, "test-api".getBytes(StandardCharsets.UTF_8));
            fail("A record from another credential slot was accepted");
        } catch (GeneralSecurityException expected) {
            // Android Keystore providers can report different authentication errors.
        }
    }
}
