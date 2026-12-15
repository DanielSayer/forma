package app.forma.launcher.ai;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/**
 * Runs the real sign-in, loopback callback, credential store and generation together. Only
 * OpenAI's servers are replaced, at the transport boundary.
 */
public class ChatGPTTest {

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private final FakeOpenAI openai = new FakeOpenAI();
    private final AtomicLong now = new AtomicLong(1_000_000_000_000L);
    private FakeOpenAI.Issuer issuer;
    private File directory;
    private NativeAI ai;
    private String nonce;
    private String subject = "user-1";

    @Before
    public void setUp() throws Exception {
        issuer = new FakeOpenAI.Issuer();
        directory = folder.newFolder("credentials");
        ai = new NativeAI(openai, new CredentialStore(directory, new FakeOpenAI.MemoryVault()), now::get);
        openai.routes.put(Endpoints.JWKS, r -> FakeOpenAI.json(200, issuer.keys()));
        openai.routes.put(Endpoints.TOKEN, r -> {
            Map<String, String> form = r.form();
            if (form.get("grant_type").equals("refresh_token")) {
                if (!form.get("refresh_token").equals("refresh-1")) return FakeOpenAI.json(400, new JSONObject().put("error", "invalid_grant"));
                return FakeOpenAI.json(200, new JSONObject().put("access_token", "access-2").put("refresh_token", "refresh-2").put("expires_in", 3600));
            }
            String id = issuer.sign(
                new JSONObject()
                    .put("iss", Endpoints.ISSUER)
                    .put("aud", form.get("client_id"))
                    .put("sub", subject)
                    .put("email", "sam@example.com")
                    .put("nonce", nonce)
                    .put("exp", now.get() / 1000 + 3600)
            );
            return FakeOpenAI.json(
                200,
                new JSONObject()
                    .put("id_token", id)
                    .put("access_token", "access-1")
                    .put("refresh_token", "refresh-1")
                    .put("scope", ChatGPT.SCOPE)
                    .put("expires_in", 3600)
            );
        });
        openai.routes.put(Endpoints.MODELS, r ->
            FakeOpenAI.json(
                200,
                new JSONObject().put(
                    "models",
                    new JSONArray()
                        .put(new JSONObject().put("slug", "plan-model").put("display_name", "Plan model").put("visibility", "list"))
                        .put(new JSONObject().put("slug", "hidden-model").put("display_name", "Hidden").put("visibility", "hide"))
                )
            )
        );
        openai.routes.put(Endpoints.RESPONSES, r -> FakeOpenAI.stream(FakeOpenAI.completed("{\"name\":\"Plan\"}")));
        openai.routes.put(Endpoints.REVOKE, r -> FakeOpenAI.reply(200, ""));
    }

    private static Map<String, String> query(String url) throws Exception {
        Map<String, String> params = new HashMap<>();
        for (String pair : URI.create(url).getRawQuery().split("&")) {
            int eq = pair.indexOf('=');
            params.put(URLDecoder.decode(pair.substring(0, eq), "UTF-8"), URLDecoder.decode(pair.substring(eq + 1), "UTF-8"));
        }
        return params;
    }

    private static int visit(String url) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        int status = connection.getResponseCode();
        connection.disconnect();
        return status;
    }

    /** Opens sign-in, lets the browser return with the given extra parameters and waits. */
    private Map<String, String> signIn(String extra) throws Exception {
        ChatGPT.Attempt attempt = ai.chatgpt.begin();
        Map<String, String> params = query(attempt.url);
        nonce = params.get("nonce");
        Thread waiting = new Thread(() -> attempt.await(10000));
        waiting.start();
        String redirect = params.get("redirect_uri");
        assertEquals(400, visit(redirect + "?state=forged&code=c&client_id=oaiapp_1"));
        assertTrue(ai.chatgpt.status().optBoolean("pending"));
        assertEquals(200, visit(redirect + "?state=" + params.get("state") + "&code=c" + extra));
        waiting.join(10000);
        return params;
    }

    @Test
    public void signInKeepsTokensNativeRefreshesAndRevokesOnSignOut() throws Exception {
        Map<String, String> first = signIn("&client_id=oaiapp_1");
        assertEquals("dynamic_agent_client", first.get("client_id"));
        assertEquals("Forma", first.get("agent_name_hint"));
        assertTrue(first.get("redirect_uri").startsWith("http://127.0.0.1:"));
        assertEquals("S256", first.get("code_challenge_method"));

        Map<String, String> exchange = openai.to(Endpoints.TOKEN).get(0).form();
        assertEquals("oaiapp_1", exchange.get("client_id"));
        assertEquals(first.get("redirect_uri"), exchange.get("redirect_uri"));

        JSONObject status = ai.status();
        assertEquals("sam@example.com", status.getJSONObject("chatgpt").getString("account"));
        assertEquals(1, status.getJSONObject("chatgpt").getJSONArray("models").length());
        assertFalse(status.toString().contains("access-1"));
        assertFalse(status.toString().contains("refresh-1"));
        for (File file : directory.listFiles()) assertFalse(new String(Files.readAllBytes(file.toPath())).contains("refresh-1"));

        String payload = new JSONObject().put("instructions", "x").put("input", new JSONArray()).toString();
        assertEquals("{\"name\":\"Plan\"}", ai.generate("chatgpt", "plan-model", payload).raw);
        assertEquals("Bearer access-1", openai.to(Endpoints.RESPONSES).get(0).headers.get("Authorization"));
        AIError hidden = assertThrows(AIError.class, () -> ai.generate("chatgpt", "hidden-model", payload));
        assertEquals("Choose an available ChatGPT model.", hidden.getMessage());

        now.addAndGet(3600 * 1000);
        ai.generate("chatgpt", "plan-model", payload);
        assertEquals("Bearer access-2", openai.to(Endpoints.RESPONSES).get(1).headers.get("Authorization"));

        assertNull(ai.chatgpt.signOut());
        assertEquals("refresh-2", openai.to(Endpoints.REVOKE).get(0).form().get("token"));
        assertFalse(ai.status().getJSONObject("chatgpt").has("account"));
        AIError gone = assertThrows(AIError.class, () -> ai.generate("chatgpt", "plan-model", payload));
        assertEquals(ChatGPT.RECONNECT, gone.getMessage());

        // A later sign-in on this tablet reuses the issued client and host instead of registering again.
        Map<String, String> second = signIn("");
        assertEquals("oaiapp_1", second.get("client_id"));
        assertEquals(first.get("ext_agent_host_id"), second.get("ext_agent_host_id"));
        assertFalse(second.containsKey("agent_name_hint"));
        assertNotEquals(first.get("state"), second.get("state"));
        assertTrue(ai.status().getJSONObject("chatgpt").has("account"));
    }

    @Test
    public void aDifferentAccountOrMissingPlanScopeStoresNothing() throws Exception {
        signIn("&client_id=oaiapp_1");
        ai.chatgpt.signOut();
        subject = "someone-else";
        signIn("");
        JSONObject status = ai.status().getJSONObject("chatgpt");
        assertFalse(status.has("account"));
        assertTrue(status.getString("error").startsWith("ChatGPT sign-in failed"));

        subject = "user-1";
        FakeOpenAI.Route original = openai.routes.get(Endpoints.TOKEN);
        openai.routes.put(Endpoints.TOKEN, r -> {
            Transport.Reply reply = original.answer(r);
            JSONObject token = new JSONObject(reply.text(100_000)).put("scope", "openid profile email");
            return FakeOpenAI.json(200, token);
        });
        signIn("");
        status = ai.status().getJSONObject("chatgpt");
        assertFalse(status.has("account"));
        assertEquals("ChatGPT plan access was not granted.", status.getString("error"));
    }

    @Test
    public void anExpiredRefreshTokenAsksToReconnectAndUnconfirmedRevocationWarns() throws Exception {
        signIn("&client_id=oaiapp_1");
        openai.routes.put(Endpoints.REVOKE, r -> FakeOpenAI.reply(503, ""));
        String warning = ai.chatgpt.signOut();
        assertTrue(warning.contains("Revocation was not confirmed"));
        assertEquals(2, openai.to(Endpoints.REVOKE).size());

        signIn("");
        openai.routes.put(Endpoints.TOKEN, r -> FakeOpenAI.json(400, new JSONObject().put("error", "refresh_token_expired")));
        now.addAndGet(3600 * 1000);
        String payload = new JSONObject().put("input", new JSONArray()).toString();
        AIError error = assertThrows(AIError.class, () -> ai.generate("chatgpt", "plan-model", payload));
        assertEquals(ChatGPT.RECONNECT, error.getMessage());
        assertFalse(ai.status().getJSONObject("chatgpt").has("account"));
    }
}
