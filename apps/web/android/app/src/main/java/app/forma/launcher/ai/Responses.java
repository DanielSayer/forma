package app.forma.launcher.ai;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Streams one Responses API request. The web view supplies the instructions, input and schema;
 * the destination, credential, storage and streaming settings are fixed here.
 */
public final class Responses {

    public static final class Result {

        public final String raw;
        public final String model;
        public final Integer input;
        public final Integer output;

        Result(String raw, String model, Integer input, Integer output) {
            this.raw = raw;
            this.model = model;
            this.input = input;
            this.output = output;
        }
    }

    private static final Set<String> PAYLOAD_KEYS = Set.of("instructions", "input", "text");
    private static final Pattern MODEL = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,99}");
    private static final int PAYLOAD_LIMIT = 200_000;
    private static final int STREAM_LIMIT = 4_000_000;

    private final Transport transport;

    public Responses(Transport transport) {
        this.transport = transport;
    }

    public static boolean validModel(String model) {
        return model != null && MODEL.matcher(model).matches();
    }

    /** Builds the request body, refusing anything beyond instructions, input and text format. */
    static byte[] body(String model, String payload) throws AIError {
        if (!validModel(model)) throw new AIError("Choose an available model.");
        if (payload == null || payload.length() > PAYLOAD_LIMIT) throw new AIError("This request is too large.");
        try {
            JSONObject body = new JSONObject(payload);
            for (Iterator<String> keys = body.keys(); keys.hasNext(); ) {
                if (!PAYLOAD_KEYS.contains(keys.next())) throw new AIError("Forma sent an unsupported request.");
            }
            body.put("model", model).put("store", false).put("stream", true);
            return body.toString().getBytes(StandardCharsets.UTF_8);
        } catch (JSONException e) {
            throw new AIError("Forma sent an unsupported request.");
        }
    }

    public Result generate(String credential, String model, String payload) throws AIError {
        byte[] body = body(model, payload);
        Map<String, String> headers = Map.of(
            "Authorization",
            "Bearer " + credential,
            "Content-Type",
            "application/json",
            "Accept",
            "text/event-stream"
        );
        try (Transport.Reply reply = transport.send("POST", Endpoints.RESPONSES, headers, body)) {
            if (reply.status != 200) throw new AIError(statusMessage(reply.status));
            return read(new BufferedReader(new InputStreamReader(reply.body, StandardCharsets.UTF_8)));
        } catch (IOException e) {
            throw new AIError("OpenAI request failed. Check your connection and try again.");
        }
    }

    public static String statusMessage(int status) {
        return switch (status) {
            case 401 -> "OpenAI rejected the credentials. Reconnect or check the API key.";
            case 429 -> "OpenAI usage or rate limit reached. Check usage before retrying.";
            case 400 -> "OpenAI rejected this structured request. Check model compatibility.";
            case 403, 404 -> "This account cannot use the selected model.";
            default -> "OpenAI request failed. Check your connection and try again.";
        };
    }

    private static Result read(BufferedReader reader) throws IOException, AIError {
        StringBuilder data = new StringBuilder();
        int total = 0;
        String line;
        while ((line = reader.readLine()) != null) {
            total += line.length();
            if (total > STREAM_LIMIT) throw new AIError("The response was too large.");
            if (line.startsWith("data:")) {
                if (data.length() > 0) data.append('\n');
                data.append(line.substring(5).trim());
                continue;
            }
            if (!line.isEmpty() || data.length() == 0) continue;
            Result result = event(data.toString());
            data.setLength(0);
            if (result != null) return result;
        }
        if (data.length() > 0) {
            Result result = event(data.toString());
            if (result != null) return result;
        }
        throw new AIError("The response ended before generation completed.");
    }

    private static Result event(String data) throws AIError {
        if (data.equals("[DONE]")) return null;
        JSONObject event;
        try {
            event = new JSONObject(data);
        } catch (JSONException e) {
            throw new AIError("OpenAI sent an unreadable response. Try again.");
        }
        String type = event.optString("type");
        if (type.equals("error") || type.equals("response.failed") || type.equals("response.incomplete"))
            throw new AIError(failure(event));
        if (!type.equals("response.completed")) return null;
        JSONObject response = event.optJSONObject("response");
        if (response == null) throw new AIError("OpenAI sent an unreadable response. Try again.");
        StringBuilder raw = new StringBuilder();
        JSONArray output = response.optJSONArray("output");
        for (int i = 0; output != null && i < output.length(); i++) {
            JSONObject item = output.optJSONObject(i);
            if (item == null || !item.optString("type").equals("message")) continue;
            JSONArray content = item.optJSONArray("content");
            for (int j = 0; content != null && j < content.length(); j++) {
                JSONObject part = content.optJSONObject(j);
                if (part == null) continue;
                if (part.optString("type").equals("refusal"))
                    throw new AIError("The model declined this request. Try another description.");
                if (part.optString("type").equals("output_text")) raw.append(part.optString("text"));
            }
        }
        JSONObject usage = response.optJSONObject("usage");
        return new Result(
            raw.toString(),
            response.optString("model"),
            usage != null && usage.has("input_tokens") ? usage.optInt("input_tokens") : null,
            usage != null && usage.has("output_tokens") ? usage.optInt("output_tokens") : null
        );
    }

    private static String failure(JSONObject event) {
        JSONObject response = event.optJSONObject("response");
        JSONObject error = response != null ? response.optJSONObject("error") : event.optJSONObject("error");
        String code = error != null ? error.optString("code") : event.optString("code");
        if (code.startsWith("subscription_sharing_usage"))
            return "Your ChatGPT plan's usage limit is reached or unavailable. Check usage, then try again later.";
        return "Generation did not finish. Check model access and usage limits or simplify the request.";
    }
}
