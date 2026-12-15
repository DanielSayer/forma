package app.forma.launcher.ai;

import java.io.IOException;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.RSAPublicKeySpec;
import java.util.Base64;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Verifies an OpenAI ID token: RS256 signature from the published keys, issuer, audience, expiry and nonce. */
public final class IdToken {

    public final String subject;
    public final String email;

    private IdToken(String subject, String email) {
        this.subject = subject;
        this.email = email;
    }

    public static IdToken verify(Transport transport, String token, String audience, String nonce, long nowMillis)
        throws IOException, GeneralSecurityException {
        String[] parts = token.split("\\.");
        if (parts.length != 3) throw new GeneralSecurityException("Malformed token");
        Base64.Decoder decoder = Base64.getUrlDecoder();
        try {
            JSONObject header = new JSONObject(new String(decoder.decode(parts[0]), StandardCharsets.UTF_8));
            if (!header.optString("alg").equals("RS256")) throw new GeneralSecurityException("Unexpected algorithm");
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initVerify(key(transport, header.optString("kid")));
            signature.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
            if (!signature.verify(decoder.decode(parts[2]))) throw new GeneralSecurityException("Bad signature");

            JSONObject claims = new JSONObject(new String(decoder.decode(parts[1]), StandardCharsets.UTF_8));
            String subject = claims.optString("sub");
            if (!claims.optString("iss").equals(Endpoints.ISSUER)) throw new GeneralSecurityException("Issuer");
            if (!audienceIncludes(claims.opt("aud"), audience)) throw new GeneralSecurityException("Audience");
            if (!claims.has("exp") || claims.getLong("exp") * 1000 <= nowMillis) throw new GeneralSecurityException("Expired");
            if (!claims.optString("nonce").equals(nonce) || nonce.isEmpty()) throw new GeneralSecurityException("Nonce");
            if (subject.isEmpty()) throw new GeneralSecurityException("Subject");
            return new IdToken(subject, claims.optString("email", ""));
        } catch (JSONException | IllegalArgumentException e) {
            throw new GeneralSecurityException("Malformed token", e);
        }
    }

    private static boolean audienceIncludes(Object aud, String audience) {
        if (aud instanceof String value) return value.equals(audience);
        if (!(aud instanceof JSONArray values)) return false;
        for (int i = 0; i < values.length(); i++) if (audience.equals(values.optString(i))) return true;
        return false;
    }

    private static PublicKey key(Transport transport, String kid) throws IOException, GeneralSecurityException, JSONException {
        JSONArray keys;
        try (Transport.Reply reply = transport.send("GET", Endpoints.JWKS, Map.of(), null)) {
            if (reply.status != 200) throw new IOException("Key set unavailable");
            keys = new JSONObject(reply.text(200_000)).getJSONArray("keys");
        }
        Base64.Decoder decoder = Base64.getUrlDecoder();
        for (int i = 0; i < keys.length(); i++) {
            JSONObject jwk = keys.getJSONObject(i);
            if (!jwk.optString("kty").equals("RSA") || !jwk.optString("kid").equals(kid)) continue;
            RSAPublicKeySpec spec = new RSAPublicKeySpec(
                new BigInteger(1, decoder.decode(jwk.getString("n"))),
                new BigInteger(1, decoder.decode(jwk.getString("e")))
            );
            return KeyFactory.getInstance("RSA").generatePublic(spec);
        }
        throw new GeneralSecurityException("Unknown signing key");
    }
}
