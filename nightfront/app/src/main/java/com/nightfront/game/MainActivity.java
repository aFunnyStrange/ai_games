package com.nightfront.game;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Debug;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebMessage;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.IOException;

/** Fullscreen, bundled game with native LAN and opt-in loopback transports. */
public final class MainActivity extends Activity {
    private static final String GAME_URL = "file:///android_asset/index.html";
    private static final int WRITE_LOG_PERMISSION = 20;
    // One writer and one uncaught exception hook per app process, even on recreation.
    private static DiagnosticLog journal;
    private boolean exporting;
    private WebView game;
    private Room room;
    // Send data, not a different JavaScript program for each snapshot. All
    // LAN events share one ordered channel. file: has an opaque origin, so
    // only post while the bundled, navigation-locked document is active.
    private final LanLink link = new LanLink((type, data) -> runOnUiThread(() -> {
        if (game != null && GAME_URL.equals(game.getUrl())) {
            game.postWebMessage(new WebMessage("nightfront/" + type + "\n" +
                    (data == null ? "" : data)), Uri.EMPTY);
        }
    }));

    private final class Room {
        private final LocalMcp mcp = new LocalMcp(this::mcpEvent);
        private volatile int generation;
        private boolean disposed;

        @JavascriptInterface public synchronized void policy(int id, String host, String vector) {
            if (disposed || host == null || vector == null) return;
            new Thread(() -> {
                String reply;
                try { reply = PolicyClient.query(host, vector); }
                catch (IOException ex) { reply = ""; }
                String js = "window.policyReply(" + id + "," + JSONObject.quote(reply) + ")";
                runOnUiThread(() -> { if (room == this && !disposed) script(js); });
            }, "nightfront-policy").start();
        }

        @JavascriptInterface public void host() { link.host(); }
        @JavascriptInterface public void join(String address) { link.join(address); }
        @JavascriptInterface public void send(String json) { link.send(json); }
        @JavascriptInterface public void close() { link.close(); }
        @JavascriptInterface public synchronized void mcpOpen() { if (!disposed) mcp.open(); }
        @JavascriptInterface public void mcpReply(String id, String json) { mcp.reply(id, json); }
        @JavascriptInterface public synchronized void mcpClose() {
            mcp.close();
            generation++;
        }
        @JavascriptInterface public void diagnose(String text) { journal.record("game", text); }
        private final String userAgent = game.getSettings().getUserAgentString();
        private boolean checkedRelease;
        private volatile ReleaseCheck offer;
        private ApkDownload transfer;
        private boolean ready, waitingPermission;

        @JavascriptInterface public synchronized void checkRelease() {
            if (disposed || checkedRelease) return;
            checkedRelease = true;
            new Thread(() -> {
                try {
                    offer = ReleaseCheck.query(userAgent);
                    String version = offer.version;
                    journal.record("update", "public release " + version);
                    runOnUiThread(() -> {
                        if (room == this && game != null) {
                            script("window.nightfrontRelease && window.nightfrontRelease(" +
                                    JSONObject.quote(version) + "," + offer.size + ")");
                        }
                    });
                } catch (Exception error) {
                    journal.record("update", "skipped " + error.getClass().getSimpleName());
                }
            }, "nightfront-update").start();
        }

        private void progress(String status, long done, long total) {
            if (room == this && game != null)
                script("window.nightfrontProgress && window.nightfrontProgress(" +
                        JSONObject.quote(status) + "," + done + "," + total + ")");
        }

        @JavascriptInterface public void downloadUpdate(String version) {
            runOnUiThread(() -> {
                if (room != this || disposed || transfer != null || offer == null || !offer.version.equals(version)) return;
                ready = false;
                int ticket = ++updateTicket;
                ApkDownload job = new ApkDownload(getApplicationContext(), offer, userAgent,
                        (state, done, total) -> runOnUiThread(() -> {
                            if (updateTicket == ticket) progress(state, done, total);
                        }));
                transfer = job;
                new Thread(() -> {
                    String result = "ready";
                    try {
                        job.run();
                    } catch (Exception error) {
                        result = error instanceof SecurityException ? "invalid" : "failed";
                        journal.record("update", result + " " + error.getClass().getSimpleName());
                    }
                    String state = result;
                    runOnUiThread(() -> {
                        if (transfer != job || disposed) return;
                        transfer = null;
                        ready = state.equals("ready");
                        journal.record("update", state + " " + version);
                        progress(state, 0, 0);
                    });
                }, "nightfront-download").start();
            });
        }

        private volatile int updateTicket;
        private void stopDownload() {
            updateTicket++;
            if (transfer != null) transfer.cancel();
            transfer = null;
            waitingPermission = ready = false;
        }

        @JavascriptInterface public void cancelUpdate() { runOnUiThread(this::stopDownload); }
        @JavascriptInterface public void installUpdate() { runOnUiThread(this::install); }

        private void install() {
            if (room != this || disposed || !ready) return;
            try {
                if (!UpdateProvider.apk(MainActivity.this).isFile()) {
                    progress("failed", 0, 0);
                } else if (!getPackageManager().canRequestPackageInstalls()) {
                    waitingPermission = true;
                    progress("permission", 0, 0);
                    startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + getPackageName())));
                } else {
                    startActivity(new Intent(Intent.ACTION_VIEW)
                            .setDataAndType(UpdateProvider.URI, UpdateProvider.MIME)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                }
            } catch (RuntimeException error) {
                waitingPermission = false;
                journal.record("update", "install " + error.getClass().getSimpleName());
                progress("installer", 0, 0);
            }
        }

        @JavascriptInterface public void openRelease(String version) {
            runOnUiThread(() -> {
                if (room != this || game == null) return;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(ReleaseCheck.PAGE)));
                } catch (RuntimeException error) {
                    journal.record("update", "browser unavailable");
                }
            });
        }

        @JavascriptInterface public void exportLogs() { runOnUiThread(MainActivity.this::exportLogs); }
        @JavascriptInterface public void exitGame() {
            dispose();
            runOnUiThread(MainActivity.this::finish);
        }

        private synchronized void dispose() {
            disposed = true;
            runOnUiThread(this::stopDownload);
            mcpClose();
        }

        private void mcpEvent(String type, String data, String body) {
            int opened = generation;
            String code = "window.mcpEvent && window.mcpEvent(" + JSONObject.quote(type)
                    + "," + JSONObject.quote(data) + (body == null ? "" : "," + JSONObject.quote(body)) + ")";
            runOnUiThread(() -> {
                // A queued request must never reach a replacement room or WebView.
                if (generation == opened && room == this) script(code);
            });
        }
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (journal == null) {
            journal = new DiagnosticLog(getNoBackupFilesDir());
            journal.installCrashHandler();
            // A killed download cannot run its finally block. Only clean our own
            // abandoned partial files on the next cold start.
            java.io.File[] partials = getCacheDir().listFiles((dir, name) ->
                    name.matches("nightfront-[0-9]+\\.apk"));
            if (partials != null) for (java.io.File partial : partials) partial.delete();
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
        }
        openGame();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openGame() {
        game = new WebView(this);
        journal.record("start", DiagnosticExport.environment(this));
        game.setBackgroundColor(Color.rgb(6, 15, 34));
        game.setVerticalScrollBarEnabled(false);
        game.setHorizontalScrollBarEnabled(false);
        game.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = game.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setTextZoom(100);
        settings.setMediaPlaybackRequiresUserGesture(false);
        game.setWebViewClient(new WebViewClient() {
            @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (view == game) room.mcpClose();
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // The language button reloads the bundled page. Keep the
                // JavaScript interface confined to this exact document.
                return !request.isForMainFrame() || !GAME_URL.equals(request.getUrl().toString());
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != game) return true;
                journal.record("webview-gone", "crash=" + detail.didCrash()
                        + " priority=" + detail.rendererPriorityAtExit() + " " + heapUsage());
                room.dispose();
                link.close();
                // A dead WebView cannot be reused. Keep diagnostics available
                // in native UI rather than automatically restarting a failing page.
                game = null;
                setContentView(R.layout.recovery);
                view.destroy();
                findViewById(R.id.exportLogs).setOnClickListener(v -> exportLogs());
                findViewById(R.id.reopen).setOnClickListener(v -> openGame());
                return true;
            }
        });
        game.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage msg) {
                if (msg.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    String message = msg.sourceId() + ":" + msg.lineNumber() + " " + msg.message();
                    journal.record("js-error", message);
                    Log.e("Nightfront", message);
                } else if (msg.message().startsWith("[NF] ") &&
                        (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                    Log.i("Nightfront", msg.message());
                    journal.record("match", msg.message());
                }
                return true;
            }
        });
        room = new Room();
        game.addJavascriptInterface(room, "Room");
        setContentView(game);
        immersive();
        game.loadUrl(GAME_URL);
    }

    private static String heapUsage() {
        Runtime vm = Runtime.getRuntime();
        return "javaHeapKiB=" + (vm.totalMemory() - vm.freeMemory()) / 1024
                + " nativeHeapKiB=" + Debug.getNativeHeapAllocatedSize() / 1024;
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        journal.record("memory", "trim=" + level + " " + heapUsage());
    }

    @Override public void onLowMemory() {
        super.onLowMemory();
        journal.record("memory", "low " + heapUsage());
    }

    private void exportLogs() {
        if (exporting || isFinishing() || isDestroyed()) return;
        exporting = true;
        if (Build.VERSION.SDK_INT < 29 && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, WRITE_LOG_PERMISSION);
            return;
        }
        writeLogs();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != WRITE_LOG_PERMISSION) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) writeLogs();
        else exported("error", getString(R.string.export_permission));
    }

    private void writeLogs() {
        boolean queued = journal.submit(() -> {
            try {
                String path = DiagnosticExport.save(getApplicationContext(), journal);
                runOnUiThread(() -> exported("success", path));
            } catch (IOException | RuntimeException problem) {
                journal.record("export-error", problem.getClass().getName());
                runOnUiThread(() -> exported("error", getString(R.string.export_storage)));
            }
        });
        if (!queued) exported("error", getString(R.string.export_busy));
    }

    private void exported(String status, String message) {
        exporting = false;
        if (isFinishing() || isDestroyed()) return;
        if (game == null) {
            new AlertDialog.Builder(this).setTitle("success".equals(status) ? R.string.export_ok : R.string.export_failed)
                    .setMessage(message).setPositiveButton(android.R.string.ok, null).show();
        } else {
            script("window.logExported && logExported(" + JSONObject.quote(status)
                    + "," + JSONObject.quote(message) + ")");
        }
    }

    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) immersive();
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private void script(String code) {
        if (game != null) game.evaluateJavascript(code, null);
    }

    @Override public void onBackPressed() {
        if (game == null) finish();
        else script("window.goBack ? goBack() : Room.exitGame()");
    }

    @Override protected void onPause() {
        script("window.backgroundGame && backgroundGame()");
        journal.record("pause", heapUsage());
        if (game != null) game.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        journal.record("resume", heapUsage());
        if (game != null) game.onResume();
        if (room != null && room.waitingPermission) {
            room.waitingPermission = false;
            if (getPackageManager().canRequestPackageInstalls()) {
                room.progress("ready", 0, 0);
                room.install();
            }
        }
        script("window.foregroundGame && foregroundGame()");
    }

    @Override protected void onDestroy() {
        room.dispose();
        link.close();
        journal.record("activity", "destroy");
        if (game != null) {
            game.removeJavascriptInterface("Room");
            game.destroy();
            game = null;
        }
        super.onDestroy();
    }
}
