package app.forma.launcher.sources;

import app.forma.launcher.ai.CredentialStore;
import app.forma.launcher.ai.Loopback;
import app.forma.launcher.ai.Transport;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

final class CorosAccount {
    private static final String GRANT = "coros";
    private static final String DISCOVERY = "https://mcp.coros.com/.well-known/oauth-protected-resource/mcp";
    private static final String SCOPE = "mcp.tools offline_access";
    private static final Set<String> HOSTS = Set.of("mcp.coros.com", "mcpus.coros.com", "mcpeu.coros.com", "mcpcn.coros.com");
    private final Transport http;
    private final CredentialStore store;
    private volatile Loopback pending;

    CorosAccount(Transport http, CredentialStore store) {
        this.http = http;
        this.store = store;
    }

    static boolean allowed(String url) {
        URI uri = URI.create(url);
        return "https".equals(uri.getScheme()) && HOSTS.contains(uri.getRawAuthority());
    }

    private static String endpoint(JSONObject metadata, String key) throws Exception {
        String url = metadata.getString(key);
        if (!allowed(url)) throw new IOException("Unexpected COROS endpoint");
        return url;
    }

    private static String random() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String form(JSONObject fields) throws Exception {
        StringBuilder body = new StringBuilder();
        var keys = fields.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (body.length() > 0) body.append('&');
            body.append(key).append('=').append(URLEncoder.encode(fields.getString(key), "UTF-8"));
        }
        return body.toString();
    }

    private JSONObject request(String url, String type, String body) throws Exception {
        try (var reply = http.send(body == null ? "GET" : "POST", url, Map.of("Content-Type", type),
                body == null ? null : body.getBytes(StandardCharsets.UTF_8))) {
            String text = reply.text(256_000);
            if (reply.status / 100 != 2) {
                if (reply.status == 400 && text.contains("invalid_grant")) throw new McpReader.Unauthorized();
                throw new IOException("COROS service unavailable");
            }
            return text.isEmpty() ? new JSONObject() : new JSONObject(text);
        }
    }

    void cancel() {
        Loopback callback = pending;
        if (callback != null) callback.close();
    }

    void connect(Consumer<String> launch) throws Exception {
        try (Loopback callback = new Loopback()) {
            pending = callback;
            JSONObject resource = request(DISCOVERY, "application/json", null);
            String issuer = resource.getJSONArray("authorization_servers").getString(0);
            if (!allowed(issuer)) throw new IOException("Unexpected issuer");
            JSONObject meta = request(issuer + "/.well-known/oauth-authorization-server", "application/json", null);
            if (!issuer.equals(meta.getString("issuer"))) throw new IOException("Issuer mismatch");
            JSONObject registration = new JSONObject().put("client_name", "Forma")
                .put("redirect_uris", new JSONArray().put(callback.redirect()))
                .put("grant_types", new JSONArray().put("authorization_code").put("refresh_token"))
                .put("response_types", new JSONArray().put("code"))
                .put("token_endpoint_auth_method", "none").put("scope", SCOPE);
            String client = request(endpoint(meta,"registration_endpoint"), "application/json", registration.toString()).getString("client_id");
            String state = random(), verifier = random();
            String challenge = Base64.getUrlEncoder().withoutPadding().encodeToString(
                MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
            String target = endpoint(resource,"resource");
            JSONObject auth = new JSONObject().put("client_id", client).put("redirect_uri", callback.redirect())
                .put("response_type", "code").put("scope", SCOPE).put("resource", target)
                .put("state", state).put("code_challenge_method", "S256").put("code_challenge", challenge);
            launch.accept(endpoint(meta,"authorization_endpoint") + "?" + form(auth));
            String[] code = new String[1];
            callback.serve(params -> {
                if (!state.equals(params.get("state"))) return null;
                code[0] = params.get("code");
                return code[0] == null ? "Sign-in cancelled. Return to Forma." : "Return to Forma to finish connecting COROS.";
            }, 300_000);
            if (code[0] == null) throw new IOException("Sign-in cancelled");
            JSONObject grant = new JSONObject().put("client_id", client).put("resource", target)
                .put("token", endpoint(meta,"token_endpoint")).put("revoke", endpoint(meta,"revocation_endpoint"));
            issue(grant, new JSONObject().put("grant_type","authorization_code").put("code",code[0])
                .put("redirect_uri",callback.redirect()).put("code_verifier",verifier));
        } finally {
            pending = null;
        }
    }

    private void issue(JSONObject grant, JSONObject params) throws Exception {
        params.put("client_id", grant.getString("client_id")).put("resource",grant.getString("resource"));
        JSONObject response = request(grant.getString("token"), "application/x-www-form-urlencoded", form(params));
        grant.put("access",response.getString("access_token"));
        if (response.has("refresh_token")) grant.put("refresh",response.getString("refresh_token"));
        grant.put("expires", System.currentTimeMillis() + response.optLong("expires_in",3600) * 1000L);
        store.write(GRANT,grant.toString());
    }

    boolean connected() throws Exception { return store.read(GRANT) != null; }

    JSONArray runs(String start, String end) throws Exception {
        String saved = store.read(GRANT);
        if (saved == null) throw new McpReader.Unauthorized();
        JSONObject grant = new JSONObject(saved);
        try {
            if (grant.getLong("expires") > System.currentTimeMillis()+60000) {
                try { return read(grant,start,end); }
                catch (McpReader.Unauthorized expired) { /* Retry once with a refreshed token. */ }
            }
            if (!grant.has("refresh")) throw new McpReader.Unauthorized();
            issue(grant,new JSONObject().put("grant_type","refresh_token").put("refresh_token",grant.getString("refresh")));
            return read(grant,start,end);
        } catch (McpReader.Unauthorized invalid) {
            store.delete(GRANT);
            throw invalid;
        }
    }

    private JSONArray read(JSONObject grant, String start, String end) throws Exception {
        return CorosActivities.runs(new McpReader(http,grant.getString("resource"),grant.getString("access")),start,end);
    }

    boolean disconnect() throws Exception {
        String saved = store.read(GRANT);
        store.delete(GRANT);
        if (saved == null) return true;
        try {
            JSONObject grant = new JSONObject(saved);
            JSONObject params = new JSONObject().put("client_id",grant.getString("client_id"))
                .put("token",grant.optString("refresh",grant.getString("access")))
                .put("token_type_hint",grant.has("refresh")?"refresh_token":"access_token");
            request(grant.getString("revoke"),"application/x-www-form-urlencoded",form(params));
            return true;
        } catch (Exception unavailable) { return false; }
    }
}
