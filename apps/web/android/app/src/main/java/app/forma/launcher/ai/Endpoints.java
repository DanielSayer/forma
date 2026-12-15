package app.forma.launcher.ai;

import java.util.Set;

/** The only destinations credentials are ever sent to. */
public final class Endpoints {

    public static final String ISSUER = "https://auth.openai.com";
    public static final String RESOURCE = "https://api.openai.com/v1";
    public static final String AUTHORIZE = ISSUER + "/api/accounts/authorize";
    public static final String TOKEN = ISSUER + "/api/accounts/oauth/token";
    public static final String REVOKE = ISSUER + "/api/accounts/oauth/revoke";
    public static final String JWKS = ISSUER + "/.well-known/jwks.json";
    public static final String MODELS = RESOURCE + "/models";
    public static final String RESPONSES = RESOURCE + "/responses";

    private static final Set<String> FIXED = Set.of(TOKEN, REVOKE, JWKS, MODELS, RESPONSES);

    private Endpoints() {}

    public static boolean isFixed(String url) {
        return FIXED.contains(url);
    }
}
