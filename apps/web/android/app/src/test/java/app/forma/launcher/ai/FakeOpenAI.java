package app.forma.launcher.ai;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

/** Stands in for OpenAI's servers at the transport boundary and records every request. */
final class FakeOpenAI implements Transport {

    static final class Request {

        final String method;
        final String url;
        final Map<String, String> headers;
        final String body;

        Request(String method, String url, Map<String, String> headers, String body) {
            this.method = method;
            this.url = url;
            this.headers = headers;
            this.body = body;
        }

        Map<String, String> form() throws IOException {
            Map<String, String> params = new HashMap<>();
            for (String pair : body.split("&")) {
                int eq = pair.indexOf('=');
                params.put(
                    java.net.URLDecoder.decode(pair.substring(0, eq), "UTF-8"),
                    java.net.URLDecoder.decode(pair.substring(eq + 1), "UTF-8")
                );
            }
            return params;
        }
    }

    interface Route {
        Reply answer(Request request) throws Exception;
    }

    final List<Request> requests = new ArrayList<>();
    final Map<String, Route> routes = new HashMap<>();

    @Override
    public Reply send(String method, String url, Map<String, String> headers, byte[] body) throws IOException {
        Request request = new Request(method, url, headers, body == null ? "" : new String(body, StandardCharsets.UTF_8));
        synchronized (requests) {
            requests.add(request);
        }
        Route route = routes.get(url);
        if (route == null) throw new IOException("Unreachable: " + url);
        try {
            return route.answer(request);
        } catch (IOException e) {
            throw e;
        } catch (Exception e) {
            throw new IOException(e);
        }
    }

    List<Request> to(String url) {
        synchronized (requests) {
            return requests.stream().filter(r -> r.url.equals(url)).toList();
        }
    }

    static Reply reply(int status, String body) {
        return new Reply(status, new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }

    static Reply json(int status, JSONObject body) {
        return reply(status, body.toString());
    }

    static Reply stream(JSONObject... events) {
        StringBuilder out = new StringBuilder();
        for (JSONObject event : events) out.append("event: ").append(event.optString("type")).append("\ndata: ").append(event).append("\n\n");
        return reply(200, out.toString());
    }

    static JSONObject completed(String text) throws Exception {
        return new JSONObject()
            .put("type", "response.completed")
            .put(
                "response",
                new JSONObject()
                    .put("model", "fixture-model")
                    .put("usage", new JSONObject().put("input_tokens", 12).put("output_tokens", 30))
                    .put(
                        "output",
                        new JSONArray().put(
                            new JSONObject()
                                .put("type", "message")
                                .put("content", new JSONArray().put(new JSONObject().put("type", "output_text").put("text", text)))
                        )
                    )
            );
    }

    /** Signs ID tokens the way OpenAI's issuer does and publishes the matching key set. */
    static final class Issuer {

        final KeyPair pair;

        Issuer() throws GeneralSecurityException {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            pair = generator.generateKeyPair();
        }

        JSONObject keys() throws Exception {
            RSAPublicKey key = (RSAPublicKey) pair.getPublic();
            Base64.Encoder url = Base64.getUrlEncoder().withoutPadding();
            return new JSONObject().put(
                "keys",
                new JSONArray().put(
                    new JSONObject()
                        .put("kty", "RSA")
                        .put("kid", "fixture")
                        .put("n", url.encodeToString(unsigned(key.getModulus().toByteArray())))
                        .put("e", url.encodeToString(unsigned(key.getPublicExponent().toByteArray())))
                )
            );
        }

        String sign(JSONObject claims) throws Exception {
            Base64.Encoder url = Base64.getUrlEncoder().withoutPadding();
            String head = url.encodeToString(new JSONObject().put("alg", "RS256").put("kid", "fixture").toString().getBytes(StandardCharsets.UTF_8));
            String body = url.encodeToString(claims.toString().getBytes(StandardCharsets.UTF_8));
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(pair.getPrivate());
            signature.update((head + "." + body).getBytes(StandardCharsets.US_ASCII));
            return head + "." + body + "." + url.encodeToString(signature.sign());
        }

        private static byte[] unsigned(byte[] bytes) {
            return bytes[0] == 0 ? java.util.Arrays.copyOfRange(bytes, 1, bytes.length) : bytes;
        }
    }

    /** A JVM stand-in for the Android Keystore with the same AES-GCM sealing. */
    static final class MemoryVault implements Vault {

        private final SecretKey key;

        MemoryVault() throws GeneralSecurityException {
            KeyGenerator generator = KeyGenerator.getInstance("AES");
            generator.init(256);
            key = generator.generateKey();
        }

        @Override
        public byte[] seal(byte[] plain, byte[] name) throws GeneralSecurityException {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key);
            cipher.updateAAD(name);
            byte[] iv = cipher.getIV();
            byte[] data = cipher.doFinal(plain);
            byte[] out = new byte[iv.length + data.length];
            System.arraycopy(iv, 0, out, 0, iv.length);
            System.arraycopy(data, 0, out, iv.length, data.length);
            return out;
        }

        @Override
        public byte[] open(byte[] sealed, byte[] name) throws GeneralSecurityException {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, sealed, 0, 12));
            cipher.updateAAD(name);
            return cipher.doFinal(sealed, 12, sealed.length - 12);
        }
    }
}
