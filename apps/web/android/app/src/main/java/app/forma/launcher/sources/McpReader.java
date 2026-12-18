package app.forma.launcher.sources;

import app.forma.launcher.ai.Transport;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

/** A single read-only MCP exchange. Only native adapters choose the endpoint and tool. */
final class McpReader {
    static class Unauthorized extends IOException {}

    private final Transport http;
    private final String resource;
    private final Map<String, String> headers = new HashMap<>();

    McpReader(Transport http, String resource, String token) {
        this.http = http;
        this.resource = resource;
        headers.put("Authorization", "Bearer " + token);
        headers.put("Content-Type", "application/json");
        headers.put("Accept", "application/json, text/event-stream");
    }

    String read(String tool, JSONObject args) throws Exception {
        String version = "2025-06-18";
        JSONObject hello = rpc(1, "initialize", new JSONObject()
            .put("protocolVersion", version).put("capabilities", new JSONObject())
            .put("clientInfo", new JSONObject().put("name", "Forma").put("version", "1")));
        headers.put("MCP-Protocol-Version", hello.optString("protocolVersion", version));
        rpc(0, "notifications/initialized", new JSONObject());
        JSONObject result = rpc(2, "tools/call", new JSONObject().put("name", tool).put("arguments", args));
        if (result.optBoolean("isError")) throw new IOException("Source rejected the query");
        var content = result.getJSONArray("content");
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < content.length(); i++) {
            JSONObject item = content.getJSONObject(i);
            if ("text".equals(item.optString("type"))) text.append(item.getString("text")).append('\n');
        }
        return text.toString().trim();
    }

    private JSONObject rpc(int id, String method, JSONObject params) throws Exception {
        JSONObject request = new JSONObject().put("jsonrpc", "2.0").put("method", method).put("params", params);
        if (id != 0) request.put("id", id);
        try (var reply = http.send("POST", resource, headers, request.toString().getBytes(StandardCharsets.UTF_8))) {
            if (reply.status == 401 || reply.status == 403) throw new Unauthorized();
            if (reply.status / 100 != 2) throw new IOException("MCP request failed");
            if (reply.session != null) headers.put("Mcp-Session-Id", reply.session);
            if (id == 0) return null;
            String body = reply.text(2_000_000).trim();
            if (body.startsWith("{")) return result(new JSONObject(body), id);
            for (String line : body.split("\n")) {
                if (!line.startsWith("data:")) continue;
                JSONObject event = new JSONObject(line.substring(5).trim());
                if (event.optInt("id") == id) return result(event, id);
            }
            throw new IOException("Missing MCP result");
        }
    }

    private JSONObject result(JSONObject message, int id) throws Exception {
        if (message.getInt("id") != id) throw new IOException("Mismatched response");
        return message.getJSONObject("result");
    }
}
