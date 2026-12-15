package app.forma.launcher.ai;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;

/**
 * Encrypted records in a directory the caller keeps out of backups. A record that cannot be
 * decrypted, for example after a restore to another device, is deleted and treated as absent.
 */
public final class CredentialStore {

    public static final String API_KEY = "api-key";
    public static final String CHATGPT = "chatgpt";
    public static final String REGISTRATION = "registration";

    private final File directory;
    private final Vault vault;

    public CredentialStore(File directory, Vault vault) {
        this.directory = directory;
        this.vault = vault;
    }

    private File file(String name) {
        return new File(directory, name + ".enc");
    }

    public synchronized String read(String name) throws IOException {
        File file = file(name);
        if (!file.exists()) return null;
        byte[] sealed = Files.readAllBytes(file.toPath());
        try {
            return new String(vault.open(sealed, name.getBytes(StandardCharsets.UTF_8)), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException e) {
            delete(name);
            return null;
        }
    }

    public synchronized void write(String name, String value) throws IOException {
        byte[] sealed;
        try {
            sealed = vault.seal(value.getBytes(StandardCharsets.UTF_8), name.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IOException("Could not encrypt credentials", e);
        }
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Could not create credential store");
        File temp = File.createTempFile(name, ".tmp", directory);
        try {
            try (FileOutputStream out = new FileOutputStream(temp)) {
                out.write(sealed);
                out.getFD().sync();
            }
            Files.move(temp.toPath(), file(name).toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } finally {
            Files.deleteIfExists(temp.toPath());
        }
    }

    public synchronized void delete(String name) throws IOException {
        Files.deleteIfExists(file(name).toPath());
    }
}
