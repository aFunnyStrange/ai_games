package com.nightfront.game;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.net.ssl.HttpsURLConnection;

/** Read the public APK filename from the checksum list without a WebView session. */
final class ReleaseCheck {
    private static final String ROOT = "https://github.com/aFunnyStrange/ai_games/releases";
    static final String PAGE = ROOT + "/tag/games";
    private static final String VERSION = "\\d{1,6}\\.\\d{1,6}\\.\\d{1,6}";
    private static final Pattern APK = Pattern.compile("(?<![\\w.-])nightfront_v(" + VERSION + ")\\.apk(?![\\w.-])");

    static String destination(String version) {
        return version != null && version.matches(VERSION)
                ? ROOT + "/download/games/nightfront_v" + version + ".apk" : PAGE;
    }

    static String read(Reader source) throws IOException {
        StringBuilder page = new StringBuilder();
        char[] block = new char[4096];
        for (int n; (n = source.read(block)) != -1;) {
            if (page.length() + n > 1024 * 1024) throw new IOException("oversize");
            page.append(block, 0, n);
        }
        Matcher m = APK.matcher(page);
        String best = null;
        long highest = -1;
        while (m.find()) {
            String version = m.group(1);
            long value = 0;
            for (String part : version.split("\\.")) value = value * 1000000L + Integer.parseInt(part);
            if (value > highest) {
                highest = value;
                best = version;
            }
        }
        if (best == null) throw new IOException("missing APK");
        return best;
    }

    static String query(String userAgent) throws IOException {
        try {
            return fetch(PAGE, userAgent);
        } catch (IOException unavailable) {
            // Some Wi-Fi networks can reach the public API but time out on github.com.
            return fetch("https://api.github.com/repos/aFunnyStrange/ai_games/releases/tags/games", userAgent);
        }
    }

    private static String fetch(String url, String userAgent) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(3000);
        connection.setReadTimeout(5000);
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setRequestProperty("User-Agent", userAgent);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
            try (InputStream stream = connection.getInputStream();
                 Reader source = new InputStreamReader(stream, StandardCharsets.UTF_8)) {
                return read(source);
            }
        } finally {
            connection.disconnect();
        }
    }
}
