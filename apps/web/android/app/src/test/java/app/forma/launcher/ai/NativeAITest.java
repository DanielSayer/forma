package app.forma.launcher.ai;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class NativeAITest {

    private static final String KEY = "sk-proj-abcdefghijklmnopqrstuvwxyz0123";

    @Rule
    public TemporaryFolder folder = new TemporaryFolder();

    private final FakeOpenAI openai = new FakeOpenAI();
    private File directory;
    private FakeOpenAI.MemoryVault vault;
    private NativeAI ai;
    private String payload;

    @Before
    public void setUp() throws Exception {
        directory = folder.newFolder("credentials");
        vault = new FakeOpenAI.MemoryVault();
        ai = new NativeAI(openai, new CredentialStore(directory, vault), System::currentTimeMillis);
        openai.routes.put(Endpoints.MODELS, r ->
            FakeOpenAI.reply(r.headers.get("Authorization").equals("Bearer " + KEY) ? 200 : 401, "{\"data\":[]}")
        );
        openai.routes.put(Endpoints.RESPONSES, r -> FakeOpenAI.stream(FakeOpenAI.completed("{\"name\":\"Water\"}")));
        payload = new JSONObject()
            .put("instructions", "Compose")
            .put("input", new JSONArray().put(new JSONObject().put("role", "user").put("content", "water")))
            .put("text", new JSONObject().put("format", new JSONObject().put("type", "json_schema")))
            .toString();
    }

    @Test
    public void aSavedKeyIsEncryptedUsedOnlyAsABearerAndRemovable() throws Exception {
        AIError missing = assertThrows(AIError.class, () -> ai.generate("openai", "gpt-5.4-mini", payload));
        assertEquals("Add an OpenAI API key in AI settings to create apps.", missing.getMessage());
        assertTrue(openai.to(Endpoints.RESPONSES).isEmpty());

        ai.saveKey("  " + KEY + "\n");
        assertTrue(ai.status().getBoolean("apiKey"));
        assertFalse(ai.status().toString().contains(KEY));
        for (File file : directory.listFiles()) assertFalse(new String(Files.readAllBytes(file.toPath())).contains("abcdefghij"));

        Responses.Result result = ai.generate("openai", "gpt-5.4-mini", payload);
        assertEquals("{\"name\":\"Water\"}", result.raw);
        assertEquals(Integer.valueOf(30), result.output);
        FakeOpenAI.Request sent = openai.to(Endpoints.RESPONSES).get(0);
        assertEquals("Bearer " + KEY, sent.headers.get("Authorization"));
        JSONObject body = new JSONObject(sent.body);
        assertEquals("gpt-5.4-mini", body.getString("model"));
        assertFalse(body.getBoolean("store"));
        assertTrue(body.getBoolean("stream"));
        assertFalse(sent.body.contains(KEY));

        ai.removeKey();
        assertFalse(ai.status().getBoolean("apiKey"));
        assertThrows(AIError.class, () -> ai.generate("openai", "gpt-5.4-mini", payload));
        assertEquals(1, openai.to(Endpoints.RESPONSES).size());
    }

    @Test
    public void aRejectedOrMalformedKeyIsNeverSaved() throws Exception {
        assertEquals("OpenAI rejected this API key.", assertThrows(AIError.class, () -> ai.saveKey("sk-wrongwrongwrongwrongwrong1")).getMessage());
        assertEquals("That doesn't look like an OpenAI API key.", assertThrows(AIError.class, () -> ai.saveKey("hello")).getMessage());
        openai.routes.put(Endpoints.MODELS, r -> {
            throw new IOException("offline");
        });
        assertTrue(assertThrows(AIError.class, () -> ai.saveKey(KEY)).getMessage().startsWith("Could not check the key"));
        assertFalse(ai.status().getBoolean("apiKey"));
        assertEquals(0, directory.listFiles().length);
    }

    @Test
    public void requestsCannotRedirectOrWidenTheCall() throws Exception {
        ai.saveKey(KEY);
        String tools = new JSONObject(payload).put("tools", new JSONArray()).toString();
        assertEquals("Forma sent an unsupported request.", assertThrows(AIError.class, () -> ai.generate("openai", "m", tools)).getMessage());
        String stored = new JSONObject(payload).put("store", true).toString();
        assertThrows(AIError.class, () -> ai.generate("openai", "m", stored));
        assertThrows(AIError.class, () -> ai.generate("openai", "../evil", payload));
        assertThrows(AIError.class, () -> ai.generate("ollama", "m", payload));
        assertTrue(openai.to(Endpoints.RESPONSES).isEmpty());
    }

    @Test
    public void streamFailuresBecomeSafeMessages() throws Exception {
        ai.saveKey(KEY);
        openai.routes.put(Endpoints.RESPONSES, r -> FakeOpenAI.reply(401, "{\"error\":{\"message\":\"Incorrect API key sk-secret\"}}"));
        AIError rejected = assertThrows(AIError.class, () -> ai.generate("openai", "m", payload));
        assertEquals("OpenAI rejected the credentials. Reconnect or check the API key.", rejected.getMessage());

        openai.routes.put(Endpoints.RESPONSES, r -> FakeOpenAI.stream(new JSONObject().put("type", "response.output_text.delta").put("delta", "{")));
        assertEquals("The response ended before generation completed.", assertThrows(AIError.class, () -> ai.generate("openai", "m", payload)).getMessage());

        JSONObject limit = new JSONObject()
            .put("type", "response.failed")
            .put("response", new JSONObject().put("error", new JSONObject().put("code", "subscription_sharing_usage_limit_exceeded")));
        openai.routes.put(Endpoints.RESPONSES, r -> FakeOpenAI.stream(limit));
        assertTrue(assertThrows(AIError.class, () -> ai.generate("openai", "m", payload)).getMessage().contains("usage limit"));

        JSONObject refusal = FakeOpenAI.completed("");
        refusal.getJSONObject("response").getJSONArray("output").getJSONObject(0).getJSONArray("content").put(0, new JSONObject().put("type", "refusal").put("refusal", "no"));
        openai.routes.put(Endpoints.RESPONSES, r -> FakeOpenAI.stream(refusal));
        assertEquals("The model declined this request. Try another description.", assertThrows(AIError.class, () -> ai.generate("openai", "m", payload)).getMessage());

        openai.routes.put(Endpoints.RESPONSES, r -> {
            throw new IOException("connection reset");
        });
        assertEquals(AIError.safe(new IOException()), assertThrows(AIError.class, () -> ai.generate("openai", "m", payload)).getMessage());
    }

    @Test
    public void unreadableCredentialsAfterARestoreAreDiscarded() throws Exception {
        ai.saveKey(KEY);
        NativeAI restored = new NativeAI(openai, new CredentialStore(directory, new FakeOpenAI.MemoryVault()), System::currentTimeMillis);
        assertFalse(restored.status().getBoolean("apiKey"));
        assertEquals(0, directory.listFiles().length);

        // Records are bound to their names, so a key file cannot be replayed as a ChatGPT session.
        CredentialStore store = new CredentialStore(directory, vault);
        store.write(CredentialStore.API_KEY, "{}");
        Files.move(new File(directory, "api-key.enc").toPath(), new File(directory, "chatgpt.enc").toPath());
        assertNull(store.read(CredentialStore.CHATGPT));
    }

    @Test
    public void theHttpsTransportOnlyReachesFixedOpenAIEndpoints() {
        HttpsTransport transport = new HttpsTransport();
        for (String url : new String[] { "https://evil.example/v1/responses", "http://api.openai.com/v1/responses", Endpoints.RESPONSES + "?x=1" }) {
            IOException error = assertThrows(IOException.class, () -> transport.send("POST", url, Map.of(), new byte[0]));
            assertEquals("Destination not allowed", error.getMessage());
        }
    }
}
