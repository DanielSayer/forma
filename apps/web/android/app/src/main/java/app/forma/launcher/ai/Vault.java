package app.forma.launcher.ai;

import java.security.GeneralSecurityException;

/** Authenticated encryption bound to a record name, so one record cannot stand in for another. */
public interface Vault {
    byte[] seal(byte[] plain, byte[] name) throws GeneralSecurityException;

    byte[] open(byte[] sealed, byte[] name) throws GeneralSecurityException;
}
