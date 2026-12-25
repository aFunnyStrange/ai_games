package com.nightfront.game;

import android.content.Context;
import android.content.pm.*;
import java.io.*;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Arrays;
import javax.net.ssl.HttpsURLConnection;

final class ApkDownload {
    interface Listener { void state(String name, long bytes, long total); }
    private final Context context;
    private final ReleaseCheck release;
    private final String ua;
    private final Listener listener;
    private volatile boolean cancelled;
    private volatile HttpsURLConnection active;
    private static final long MAX = 64 * 1024 * 1024;

    ApkDownload(Context context, ReleaseCheck release, String ua, Listener listener) {
        this.context = context;
        this.release = release;
        this.ua = ua;
        this.listener = listener;
    }

    void cancel() {
        cancelled = true;
        HttpsURLConnection connection = active;
        if (connection != null) new Thread(connection::disconnect, "update-stop").start();
    }

    private void check() throws IOException {
        if (cancelled) throw new InterruptedIOException();
    }

    void run() throws Exception {
        File temp = File.createTempFile("nightfront-", ".apk", context.getCacheDir());
        try {
            byte[] hash;
            try {
                hash = transfer(temp, release.id > 0 ? ReleaseCheck.API + "assets/" + release.id : release.download());
            } catch (IOException first) {
                check();
                hash = transfer(temp, release.download());
            }
            check();
            listener.state("verify", temp.length(), temp.length());
            StringBuilder hex = new StringBuilder();
            for (byte b : hash) hex.append(Integer.toHexString(256 + (b & 255)).substring(1));
            if (!release.digest.contentEquals(hex)) throw new SecurityException("digest");
            verify(temp);
            check();
            if (!temp.renameTo(UpdateProvider.apk(context))) throw new IOException("cache");
        } finally {
            temp.delete();
        }
    }

    @SuppressWarnings("deprecation")
    private void verify(File file) throws Exception {
        PackageManager pm = context.getPackageManager();
        PackageInfo local = pm.getPackageInfo(context.getPackageName(), PackageManager.GET_SIGNATURES);
        PackageInfo next = pm.getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNATURES);
        if (next == null || !local.packageName.equals(next.packageName) ||
                !release.version.equals(next.versionName) || next.versionCode <= local.versionCode ||
                ReleaseCheck.rank(next.versionName) <= ReleaseCheck.rank(local.versionName) ||
                local.signatures == null || local.signatures.length == 0 || !Arrays.equals(local.signatures, next.signatures))
            throw new SecurityException("package");
    }

    private byte[] transfer(File file, String address) throws Exception {
        URL url = new URL(address);
        for (int hop = 0; hop < 5; hop++) {
            check();
            String host = url.getHost();
            if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null ||
                    (url.getPort() != -1 && url.getPort() != 443) ||
                    !(host.equals("github.com") || host.equals("api.github.com") ||
                      host.equals("release-assets.githubusercontent.com") || host.equals("objects.githubusercontent.com")))
                throw new SecurityException("redirect");
            HttpsURLConnection c = (HttpsURLConnection) url.openConnection();
            active = c;
            try {
                c.setConnectTimeout(6000);
                c.setReadTimeout(15000);
                c.setInstanceFollowRedirects(false);
                c.setUseCaches(false);
                c.setRequestProperty("User-Agent", ua);
                c.setRequestProperty("Accept", "application/octet-stream");
                c.setRequestProperty("Accept-Encoding", "identity");
                int status = c.getResponseCode();
                if (status >= 300 && status < 400 && c.getHeaderField("Location") != null) {
                    url = new URL(url, c.getHeaderField("Location"));
                    continue;
                }
                if (status != 200) throw new IOException("HTTP " + status);
                long total = release.size > 0 ? release.size : Math.max(0, c.getContentLengthLong());
                if (total > MAX) throw new IOException("size");
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long bytes = 0, last = 0;
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                    byte[] buf = new byte[32768];
                    for (int n; (n = in.read(buf)) != -1;) {
                        check();
                        bytes += n;
                        if (bytes > MAX || (total > 0 && bytes > total)) throw new IOException("size");
                        digest.update(buf, 0, n);
                        out.write(buf, 0, n);
                        long now = android.os.SystemClock.elapsedRealtime();
                        if (now - last > 125 || bytes == total) {
                            listener.state("download", bytes, total);
                            last = now;
                        }
                    }
                }
                if (total > 0 && bytes != total) throw new IOException("truncated");
                return digest.digest();
            } finally {
                active = null;
                c.disconnect();
            }
        }
        throw new IOException("redirects");
    }
}
