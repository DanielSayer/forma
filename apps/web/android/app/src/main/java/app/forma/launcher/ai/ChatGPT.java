package app.forma.launcher.ai;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.LongSupplier;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Signs in with ChatGPT on this device and keeps the plan session: system browser, loopback
 * callback, PKCE exchange, ID token and scope checks, refresh, and revocation on sign-out.
 * Tokens stay in the credential store and never leave this class except as a bearer header.
 */
public final class ChatGPT {

    static final String DYNAMIC_CLIENT = "dynamic_agent_client";
    static final String SCOPE = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
    static final String PLAN_SCOPE = "chatgpt.tokens.use.direct";
    private static final Set<String> TERMINAL = Set.of(
        "invalid_grant",
        "invalid_refresh_token",
        "token_expired",
        "refresh_token_expired",
        "refresh_token_invalidated",
        "refresh_token_reused"
    );
    private static final String FAILED = "ChatGPT sign-in failed or was cancelled. Check plan eligibility and try again.";
    public static final String RECONNECT = "Reconnect ChatGPT to continue.";

    private final Transport transport;
    private final CredentialStore store;
    private final LongSupplier clock;
    private final SecureRandom random = new SecureRandom();
    private final Object renewal = new Object();
    private Attempt current;
    private String failure = "";

    public ChatGPT(Transport transport, CredentialStore store, LongSupplier clock) {
        this.transport = transport;
        this.store = store;
        this.clock = clock;
    }

    /** One sign-in attempt. Call {@link #await} on a background thread after opening {@link #url}. */
    public final class Attempt {

        public final String url;
        private final Loopback loopback;
        private final String state = token();
        private final String nonce = token();
        private final String verifier = token();
        private final JSONObject registration;

        private Attempt(Loopback loopback, JSONObject registration) throws GeneralSecurityException {
            this.loopback = loopback;
            this.registration = registration;
            String client = registration.optString("client");
            Map<String, String> query = new LinkedHashMap<>();
            query.put("client_id", client.isEmpty() ? DYNAMIC_CLIENT : client);
            query.put("ext_agent_host_id", registration.optString("host"));
            query.put("response_type", "code");
            query.put("redirect_uri", loopback.redirect());
            query.put("scope", SCOPE);
            query.put("resource", Endpoints.RESOURCE);
            query.put("state", state);
            query.put("nonce", nonce);
            query.put("code_challenge_method", "S256");
            query.put("code_challenge", challenge(verifier));
            if (client.isEmpty()) query.put("agent_name_hint", "Forma");
            url = Endpoints.AUTHORIZE + "?" + form(query);
        }

        /** Waits for the browser callback; returns once it finishes, times out or is cancelled. */
        public void await(long timeoutMillis) {
            boolean answered = loopback.serve(this::callback, timeoutMillis);
            loopback.close();
            synchronized (ChatGPT.this) {
                if (current != this) return;
                current = null;
                if (!answered) failure = "Sign-in timed out.";
            }
        }

        private String callback(Map<String, String> params) {
            if (!state.equals(params.get("state"))) return null;
            synchronized (ChatGPT.this) {
                if (current != this) return null;
            }
            String message = "Sign-in could not finish. Return to Forma.";
            String problem = FAILED;
            try {
                complete(params);
                message = "ChatGPT connected. Return to Forma.";
                problem = "";
            } catch (AIError e) {
                problem = e.getMessage();
            } catch (IOException | GeneralSecurityException | JSONException | RuntimeException ignored) {}
            synchronized (ChatGPT.this) {
                if (current == this) failure = problem;
            }
            return message;
        }

        private void complete(Map<String, String> params) throws AIError, IOException, GeneralSecurityException, JSONException {
            String saved = registration.optString("client");
            String code = params.get("code");
            String client = params.containsKey("client_id") ? params.get("client_id") : saved;
            if (params.containsKey("error") || code == null || code.isEmpty() || client == null || client.isEmpty())
                throw new AIError(FAILED);
            if (client.equals(DYNAMIC_CLIENT) || (!saved.isEmpty() && !saved.equals(client))) throw new AIError(FAILED);
            JSONObject token = post(
                Map.of(
                    "grant_type",
                    "authorization_code",
                    "client_id",
                    client,
                    "code",
                    code,
                    "code_verifier",
                    verifier,
                    "redirect_uri",
                    loopback.redirect(),
                    "resource",
                    Endpoints.RESOURCE
                )
            );
            if (token == null) throw new AIError(FAILED);
            IdToken id = IdToken.verify(transport, token.getString("id_token"), client, nonce, clock.getAsLong());
            String subject = registration.optString("subject");
            if (!subject.isEmpty() && !subject.equals(id.subject)) throw new AIError(FAILED);
            if (!scopes(token.optString("scope")).contains(PLAN_SCOPE)) throw new AIError("ChatGPT plan access was not granted.");
            String access = token.getString("access_token");
            JSONArray choices = catalog(access);
            JSONObject grant = new JSONObject()
                .put("client", client)
                .put("subject", id.subject)
                .put("account", id.email.isEmpty() ? "Connected" : id.email)
                .put("access", access)
                .put("expires", clock.getAsLong() + token.getLong("expires_in") * 1000)
                .put("choices", choices);
            if (token.has("refresh_token")) grant.put("refresh", token.getString("refresh_token"));
            synchronized (ChatGPT.this) {
                if (current != this) throw new AIError(FAILED);
                store.write(CredentialStore.REGISTRATION, new JSONObject(registration.toString()).put("client", client).put("subject", id.subject).toString());
                store.write(CredentialStore.CHATGPT, grant.toString());
            }
        }

        private void cancel() {
            loopback.close();
        }
    }

    public synchronized Attempt begin() throws IOException, GeneralSecurityException, JSONException {
        cancel();
        String saved = store.read(CredentialStore.REGISTRATION);
        JSONObject registration = saved == null ? null : new JSONObject(saved);
        if (registration == null || registration.optString("host").isEmpty()) {
            registration = new JSONObject().put("host", "urn:uuid:" + UUID.randomUUID());
            store.write(CredentialStore.REGISTRATION, registration.toString());
        }
        Loopback loopback = new Loopback();
        try {
            current = new Attempt(loopback, registration);
        } catch (GeneralSecurityException | RuntimeException e) {
            loopback.close();
            throw e;
        }
        failure = "";
        return current;
    }

    public synchronized void cancel() {
        if (current != null) current.cancel();
        current = null;
        failure = "";
    }

    /** What the settings screen shows. Never includes tokens. */
    public synchronized JSONObject status() throws JSONException {
        if (current != null) return new JSONObject().put("pending", true);
        if (!failure.isEmpty()) return new JSONObject().put("error", failure);
        try {
            JSONObject grant = grant();
            if (grant == null) return new JSONObject();
            return new JSONObject().put("account", grant.getString("account")).put("models", grant.getJSONArray("choices"));
        } catch (IOException | JSONException e) {
            return new JSONObject().put("error", "Could not restore ChatGPT. Try again.").put("retry", true);
        }
    }

    /** Returns a current access token for an available model, renewing it if it is about to expire. */
    public String access(String model) throws AIError {
        synchronized (renewal) {
            try {
                JSONObject grant = grant();
                if (grant == null) throw new AIError(RECONNECT);
                if (!offers(grant, model)) throw new AIError("Choose an available ChatGPT model.");
                if (grant.getLong("expires") > clock.getAsLong() + 60000) return grant.getString("access");
                JSONObject renewed = renew(grant);
                if (renewed == null) {
                    store.delete(CredentialStore.CHATGPT);
                    throw new AIError(RECONNECT);
                }
                store.write(CredentialStore.CHATGPT, renewed.toString());
                return renewed.getString("access");
            } catch (IOException | JSONException e) {
                throw new AIError("ChatGPT refresh unavailable. Try again shortly.");
            }
        }
    }

    /** Stops any sign-in, revokes the refresh token and deletes the tokens. Returns a warning or null. */
    public String signOut() throws IOException {
        cancel();
        synchronized (renewal) {
            JSONObject grant;
            try {
                grant = grant();
            } catch (JSONException e) {
                grant = null;
            }
            boolean confirmed = grant == null || revoke(grant);
            store.delete(CredentialStore.CHATGPT);
            return confirmed ? null : "Signed out on this tablet. Revocation was not confirmed. Disconnect Forma in ChatGPT settings.";
        }
    }

    private JSONObject grant() throws IOException, JSONException {
        String saved = store.read(CredentialStore.CHATGPT);
        return saved == null ? null : new JSONObject(saved);
    }

    private static boolean offers(JSONObject grant, String model) throws JSONException {
        JSONArray choices = grant.getJSONArray("choices");
        for (int i = 0; i < choices.length(); i++) if (choices.getJSONObject(i).getString("id").equals(model)) return true;
        return false;
    }

    private JSONObject renew(JSONObject grant) throws IOException, JSONException, AIError {
        String refresh = grant.optString("refresh");
        if (refresh.isEmpty()) return null;
        try (
            Transport.Reply reply = transport.send(
                "POST",
                Endpoints.TOKEN,
                formHeaders(),
                form(Map.of("grant_type", "refresh_token", "client_id", grant.getString("client"), "refresh_token", refresh, "resource", Endpoints.RESOURCE)).getBytes(StandardCharsets.UTF_8)
            )
        ) {
            JSONObject data = new JSONObject(reply.text(100_000));
            if (reply.status != 200) {
                Object error = data.opt("error");
                String code = error instanceof JSONObject object ? object.optString("code") : data.optString("error");
                if (TERMINAL.contains(code)) return null;
                throw new AIError("ChatGPT refresh unavailable. Try again shortly.");
            }
            String access = data.getString("access_token");
            long expires = data.getLong("expires_in");
            if (access.isEmpty() || expires <= 0) throw new AIError("ChatGPT refresh unavailable. Try again shortly.");
            if (data.has("scope") && !scopes(data.getString("scope")).contains(PLAN_SCOPE)) return null;
            JSONObject renewed = new JSONObject(grant.toString()).put("access", access).put("expires", clock.getAsLong() + expires * 1000);
            String rotated = data.optString("refresh_token");
            if (!rotated.isEmpty()) renewed.put("refresh", rotated);
            return renewed;
        }
    }

    private boolean revoke(JSONObject grant) {
        String refresh = grant.optString("refresh");
        if (refresh.isEmpty()) return true;
        byte[] body = form(
            Map.of("token", refresh, "token_type_hint", "refresh_token", "client_id", grant.optString("client"))
        ).getBytes(StandardCharsets.UTF_8);
        for (int attempt = 0; attempt < 2; attempt++) {
            try (Transport.Reply reply = transport.send("POST", Endpoints.REVOKE, formHeaders(), body)) {
                if (reply.status == 200) return true;
                if (reply.status < 500) return false;
            } catch (IOException ignored) {}
        }
        return false;
    }

    private JSONObject post(Map<String, String> params) throws IOException, JSONException {
        try (Transport.Reply reply = transport.send("POST", Endpoints.TOKEN, formHeaders(), form(params).getBytes(StandardCharsets.UTF_8))) {
            String text = reply.text(100_000);
            return reply.status == 200 ? new JSONObject(text) : null;
        }
    }

    private JSONArray catalog(String access) throws IOException, JSONException, AIError {
        JSONArray models;
        try (Transport.Reply reply = transport.send("GET", Endpoints.MODELS, Map.of("Authorization", "Bearer " + access), null)) {
            if (reply.status != 200) throw new AIError("Could not load models from your ChatGPT plan.");
            models = new JSONObject(reply.text(1_000_000)).getJSONArray("models");
        }
        JSONArray choices = new JSONArray();
        for (int i = 0; i < models.length(); i++) {
            JSONObject model = models.getJSONObject(i);
            if (!model.optString("visibility").equals("list") || !Responses.validModel(model.optString("slug"))) continue;
            choices.put(new JSONObject().put("id", model.getString("slug")).put("name", model.optString("display_name", model.getString("slug"))));
        }
        if (choices.length() == 0) throw new AIError("No models are available on this plan.");
        return choices;
    }

    private static Map<String, String> formHeaders() {
        return Map.of("Content-Type", "application/x-www-form-urlencoded");
    }

    private static Set<String> scopes(String scope) {
        return new HashSet<>(Arrays.asList(scope.trim().split("\\s+")));
    }

    static String form(Map<String, String> params) {
        StringBuilder out = new StringBuilder();
        for (Map.Entry<String, String> entry : params.entrySet()) {
            if (out.length() > 0) out.append('&');
            out.append(encode(entry.getKey())).append('=').append(encode(entry.getValue()));
        }
        return out.toString();
    }

    private static String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8").replace("+", "%20");
        } catch (java.io.UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    private String token() {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String challenge(String verifier) throws GeneralSecurityException {
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII));
        return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
    }
}
