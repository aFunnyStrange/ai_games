package com.nightfront.game;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

/** Public release metadata. URLs are constructed locally, never taken from release prose. */
final class ReleaseCheck {
    static final String PAGE = "https://github.com/aFunnyStrange/ai_games/releases/tag/games";
    static final String API = "https://api.github.com/repos/aFunnyStrange/ai_games/releases/";
    private static final Pattern APK = Pattern.compile("nightfront_v(\\d{1,6}\\.\\d{1,6}\\.\\d{1,6})\\.apk");
    final String version, digest;
    final long size, id;

    private ReleaseCheck(String v, String hash, long bytes, long assetId) {
        version = v;
        digest = hash;
        size = bytes;
        id = assetId;
    }

    String download() {
        return "https://github.com/aFunnyStrange/ai_games/releases/download/games/nightfront_v" + version + ".apk";
    }

    static long rank(String version) {
        long n = 0;
        for (String s : version.split("\\.")) n = n * 1000000 + Integer.parseInt(s);
        return n;
    }

    static ReleaseCheck query(String userAgent) throws Exception {
        try {
            JSONObject release = new JSONObject(fetch(API + "tags/games", userAgent));
            if (!"games".equals(release.getString("tag_name"))) throw new IOException("tag");
            JSONArray assets = release.getJSONArray("assets");
            ReleaseCheck best = null;
            for (int i = 0; i < assets.length(); i++) {
                JSONObject a = assets.getJSONObject(i);
                Matcher m = APK.matcher(a.getString("name"));
                String hash = a.optString("digest");
                if (m.matches() && hash.matches("sha256:[0-9a-f]{64}") &&
                        (best == null || rank(m.group(1)) > rank(best.version)))
                    best = new ReleaseCheck(m.group(1), hash.substring(7), a.getLong("size"), a.getLong("id"));
            }
            if (best != null) return best;
        } catch (IOException | JSONException unavailable) {
            // The public HTML checksum block also works when API quota runs out.
        }
        Matcher m = Pattern.compile("([a-f0-9]{64})[ \\t]+" + APK.pattern() + "(?=[\\s<]|$)")
                .matcher(fetch(PAGE, userAgent));
        if (!m.find()) throw new IOException("missing APK checksum");
        return new ReleaseCheck(m.group(2), m.group(1), 0, 0);
    }

    private static String fetch(String url, String userAgent) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(4000);
        connection.setReadTimeout(5000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setRequestProperty("User-Agent", userAgent);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
            try (Reader source = new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8)) {
                StringBuilder page = new StringBuilder();
                char[] block = new char[4096];
                for (int n; (n = source.read(block)) != -1;) {
                    if (page.length() + n > 1024 * 1024) throw new IOException("oversize");
                    page.append(block, 0, n);
                }
                return page.toString();
            }
        } finally {
            connection.disconnect();
        }
    }
}
