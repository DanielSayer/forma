package app.forma.launcher.sources;

import static org.junit.Assert.*;
import app.forma.launcher.ai.CredentialStore;
import app.forma.launcher.ai.Transport;
import app.forma.launcher.ai.Vault;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class CorosAccountTest {
    @Rule public TemporaryFolder folder = new TemporaryFolder();
    private String records = "Sport Records (2 records)\n1. Run - 2026-12-14\nLocation: hidden\nDistance: 800 m\n2. Track - 2026-12-15\nDistance: 3.1 mi";
    private boolean revoked;
    private static final String HOST = "https://mcpus.coros.com";

    private Transport.Reply response(int status, String json) {
        return new Transport.Reply(status, "session", new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8)));
    }

    private final Transport service = (method,url,headers,bytes) -> {
        assertTrue(CorosAccount.allowed(url));
        String body = bytes == null ? "" : new String(bytes, StandardCharsets.UTF_8);
        String path = URI.create(url).getPath();
        return switch (path) {
            case "/.well-known/oauth-protected-resource/mcp" -> response(200,
                "{\"resource\":\""+HOST+"/mcp\",\"authorization_servers\":[\""+HOST+"\"]}");
            case "/.well-known/oauth-authorization-server" -> response(200,
                """
                {"issuer":"HOST","registration_endpoint":"HOST/register","token_endpoint":"HOST/token",
                 "authorization_endpoint":"HOST/authorize","revocation_endpoint":"HOST/revoke"}
                """.replace("HOST",HOST));
            case "/register" -> response(201,"{\"client_id\":\"test\"}");
            case "/token" -> {
                if (body.contains("refresh_token=renew")) yield response(200,"{\"access_token\":\"new\",\"refresh_token\":\"rotated\"}");
                assertTrue(body.contains("code_verifier=") && body.contains("code=ok"));
                yield response(200,"{\"access_token\":\"old\",\"refresh_token\":\"renew\"}");
            }
            case "/revoke" -> {
                revoked = body.contains("token=rotated");
                yield response(200,"");
            }
            case "/mcp" -> {
                if ("Bearer old".equals(headers.get("Authorization"))) yield response(401,"");
                assertEquals("Bearer new",headers.get("Authorization"));
                if (body.contains("notifications/initialized")) yield response(202,"");
                if (body.contains("initialize")) yield response(200,"{\"id\":1,\"result\":{}}");
                assertEquals("session",headers.get("Mcp-Session-Id"));
                assertTrue(body.contains("querySportRecords") && body.contains("20261214"));
                yield response(200,"data: {\"id\":2,\"result\":{\"content\":[{\"type\":\"text\",\"text\":"+JSONObject.quote(records)+"}]}}\n\n");
            }
            default -> throw new IOException(path);
        };
    };

    @Test public void callbackRefreshReadAndDisconnect() throws Exception {
        CredentialStore store = new CredentialStore(folder.newFolder(),new Vault(){
            public byte[] seal(byte[] plain, byte[] name){return plain;}
            public byte[] open(byte[] sealed, byte[] name){return sealed;}
        });
        CorosAccount account = new CorosAccount(service,store);
        CompletableFuture<String> launch = new CompletableFuture<>();
        var signedIn = CompletableFuture.runAsync(() -> {
            try { account.connect(launch::complete); } catch (Exception e) { throw new RuntimeException(e); }
        });
        String auth = URLDecoder.decode(launch.get(5,TimeUnit.SECONDS),StandardCharsets.UTF_8);
        assertTrue(auth.contains("code_challenge_method=S256"));
        String redirect = auth.split("redirect_uri=")[1].split("&")[0];
        String state = auth.split("state=")[1].split("&")[0];
        assertEquals(400,callback(redirect,"wrong"));
        assertFalse(account.connected());
        assertEquals(200,callback(redirect,state));
        signedIn.get(5,TimeUnit.SECONDS);
        var resumed = new CorosAccount(service,store);
        var rows = resumed.runs("2026-12-14","2026-12-18");
        assertEquals(2,rows.length());
        assertEquals(0.8,rows.getJSONObject(0).getDouble("km"),0.001);
        assertEquals(4.989,rows.getJSONObject(1).getDouble("km"),0.001);
        assertFalse(rows.toString().contains("hidden"));
        records = "Sport Records (2 records)\n1. Run - 2026-12-14\nDistance: 2 km";
        assertThrows(IOException.class,()->resumed.runs("2026-12-14","2026-12-18"));
        assertTrue(resumed.disconnect());
        assertTrue(revoked);
        assertFalse(account.connected());
        assertThrows(McpReader.Unauthorized.class,()->account.runs("2026-12-14","2026-12-18"));
    }

    private int callback(String redirect,String state) throws IOException {
        return ((HttpURLConnection)URI.create(redirect+"?code=ok&state="+state).toURL().openConnection()).getResponseCode();
    }
    @Test public void limitsGrantDestinations() {
        assertFalse(CorosAccount.allowed("http://mcp.coros.com/mcp"));
        assertFalse(CorosAccount.allowed("https://mcp.coros.com.example.org/mcp"));
        assertFalse(CorosAccount.allowed("https://mcp.coros.com@example.org/mcp"));
    }
}
