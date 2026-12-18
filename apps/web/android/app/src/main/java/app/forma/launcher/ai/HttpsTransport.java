package app.forma.launcher.ai;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;

public final class HttpsTransport implements Transport {

    private final java.util.function.Predicate<String> allowed;

    public HttpsTransport() { this(Endpoints::isFixed); }

    public HttpsTransport(java.util.function.Predicate<String> allowed) {
        this.allowed = allowed;
    }

    @Override
    public Reply send(String method, String url, Map<String, String> headers, byte[] body) throws IOException {
        if (!allowed.test(url)) throw new IOException("Destination not allowed");
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setRequestMethod(method);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(120000);
        for (Map.Entry<String, String> header : headers.entrySet()) {
            connection.setRequestProperty(header.getKey(), header.getValue());
        }
        if (body != null) {
            connection.setDoOutput(true);
            connection.setFixedLengthStreamingMode(body.length);
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body);
            }
        }
        int status = connection.getResponseCode();
        InputStream stream = status < 400 ? connection.getInputStream() : connection.getErrorStream();
        return new Reply(status, connection.getHeaderField("Mcp-Session-Id"), stream == null ? new ByteArrayInputStream(new byte[0]) : stream);
    }
}
