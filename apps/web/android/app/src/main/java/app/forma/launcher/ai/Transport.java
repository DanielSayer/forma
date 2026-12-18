package app.forma.launcher.ai;

import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Sends one request to an allowed HTTPS endpoint. Tests substitute this remote boundary. */
public interface Transport {
    Reply send(String method, String url, Map<String, String> headers, byte[] body) throws IOException;

    final class Reply implements Closeable {

        public final int status;
        public final InputStream body;

        public final String session;

        public Reply(int status, InputStream body) { this(status, null, body); }

        public Reply(int status, String session, InputStream body) {
            this.session = session;
            this.status = status;
            this.body = body;
        }

        /** Reads at most {@code limit} bytes so a misbehaving server cannot exhaust memory. */
        public String text(int limit) throws IOException {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = body.read(buffer)) != -1) {
                if (out.size() + read > limit) throw new IOException("Response too large");
                out.write(buffer, 0, read);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }

        @Override
        public void close() throws IOException {
            body.close();
        }
    }
}
