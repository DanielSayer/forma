package app.forma.launcher.ai;

import java.io.IOException;
import java.util.Map;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** On-device OpenAI access for the plugin: the saved API key, the ChatGPT plan session and generation. */
public final class NativeAI {

    private static final Pattern KEY = Pattern.compile("sk-[A-Za-z0-9_-]{20,400}");

    public final ChatGPT chatgpt;
    private final Transport transport;
    private final CredentialStore store;
    private final Responses responses;

    public NativeAI(Transport transport, CredentialStore store, LongSupplier clock) {
        this.transport = transport;
        this.store = store;
        this.chatgpt = new ChatGPT(transport, store, clock);
        this.responses = new Responses(transport);
    }

    public JSONObject status() throws JSONException {
        boolean key;
        try {
            key = store.read(CredentialStore.API_KEY) != null;
        } catch (IOException e) {
            key = false;
        }
        return new JSONObject().put("apiKey", key).put("chatgpt", chatgpt.status());
    }

    /** Checks the key with OpenAI before saving it, so a typo is caught while the person is present. */
    public void saveKey(String key) throws AIError {
        String trimmed = key == null ? "" : key.trim();
        if (!KEY.matcher(trimmed).matches()) throw new AIError("That doesn't look like an OpenAI API key.");
        try (Transport.Reply reply = transport.send("GET", Endpoints.MODELS, Map.of("Authorization", "Bearer " + trimmed), null)) {
            if (reply.status == 401) throw new AIError("OpenAI rejected this API key.");
            if (reply.status != 200) throw new AIError(Responses.statusMessage(reply.status));
        } catch (IOException e) {
            throw new AIError("Could not check the key. Check your connection and try again.");
        }
        try {
            store.write(CredentialStore.API_KEY, trimmed);
        } catch (IOException e) {
            throw new AIError("Could not save the key on this tablet.");
        }
    }

    public void removeKey() throws IOException {
        store.delete(CredentialStore.API_KEY);
    }

    public Responses.Result generate(String provider, String model, String payload) throws AIError {
        String credential;
        if ("chatgpt".equals(provider)) credential = chatgpt.access(model);
        else if ("openai".equals(provider)) credential = apiKey();
        else throw new AIError("Choose OpenAI API or ChatGPT plan in AI settings, then retry.");
        return responses.generate(credential, model, payload);
    }

    private String apiKey() throws AIError {
        try {
            String key = store.read(CredentialStore.API_KEY);
            if (key == null) throw new AIError("Add an OpenAI API key in AI settings to create apps.");
            return key;
        } catch (IOException e) {
            throw new AIError("Could not read the saved API key. Remove it and add it again.");
        }
    }
}
