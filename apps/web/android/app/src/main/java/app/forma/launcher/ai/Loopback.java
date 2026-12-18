package app.forma.launcher.ai;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * Receives the sign-in redirect on 127.0.0.1, as OpenAI requires for open-source token sharing.
 * The browser reaches it on this device only. It answers until the handler accepts a callback,
 * the deadline passes or it is closed.
 */
public final class Loopback implements AutoCloseable {

    public interface Handler {
        /** Returns the page text to show, or null to reject the request and keep waiting. */
        String accept(Map<String, String> params);
    }

    public static final String PATH = "/auth/callback";

    private final ServerSocket server;

    public Loopback() throws IOException {
        server = new ServerSocket(0, 4, InetAddress.getByName("127.0.0.1"));
    }

    public String redirect() {
        return "http://127.0.0.1:" + server.getLocalPort() + PATH;
    }

    /** Serves requests until accepted; returns false on timeout or close. */
    public boolean serve(Handler handler, long timeoutMillis) {
        long deadline = System.currentTimeMillis() + timeoutMillis;
        while (!server.isClosed()) {
            long remaining = deadline - System.currentTimeMillis();
            if (remaining <= 0) return false;
            try {
                server.setSoTimeout((int) Math.min(remaining, Integer.MAX_VALUE));
                try (Socket socket = server.accept()) {
                    socket.setSoTimeout(10000);
                    if (answer(socket, handler)) return true;
                }
            } catch (SocketTimeoutException e) {
                return false;
            } catch (IOException | IllegalArgumentException e) {
                if (server.isClosed()) return false;
            }
        }
        return false;
    }

    private static boolean answer(Socket socket, Handler handler) throws IOException {
        BufferedReader reader = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII));
        String request = reader.readLine();
        String line;
        while ((line = reader.readLine()) != null && !line.isEmpty()) {
            // Headers are not needed; the state parameter authenticates the callback.
        }
        Map<String, String> params = request == null ? null : callback(request);
        String page = params == null ? null : handler.accept(params);
        respond(socket.getOutputStream(), page);
        return page != null;
    }

    static Map<String, String> callback(String requestLine) throws IOException {
        String[] parts = requestLine.split(" ");
        if (parts.length != 3 || !parts[0].equals("GET")) return null;
        String target = parts[1];
        int query = target.indexOf('?');
        if (!(query < 0 ? target : target.substring(0, query)).equals(PATH)) return null;
        Map<String, String> params = new HashMap<>();
        if (query < 0) return params;
        for (String pair : target.substring(query + 1).split("&")) {
            int eq = pair.indexOf('=');
            String name = URLDecoder.decode(eq < 0 ? pair : pair.substring(0, eq), "UTF-8");
            String value = eq < 0 ? "" : URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
            if (params.containsKey(name)) return null;
            params.put(name, value);
        }
        return params;
    }

    private static void respond(OutputStream out, String page) throws IOException {
        byte[] body = (page == null ? "Invalid sign-in attempt." : page).getBytes(StandardCharsets.UTF_8);
        String head =
            (page == null ? "HTTP/1.1 400 Bad Request" : "HTTP/1.1 200 OK") +
            "\r\nContent-Type: text/plain; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\nContent-Length: " +
            body.length +
            "\r\n\r\n";
        out.write(head.getBytes(StandardCharsets.US_ASCII));
        out.write(body);
        out.flush();
    }

    @Override
    public void close() {
        try {
            server.close();
        } catch (IOException ignored) {}
    }
}
