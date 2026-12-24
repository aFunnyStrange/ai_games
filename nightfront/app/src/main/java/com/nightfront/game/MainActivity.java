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

        @JavascriptInterface public synchronized void checkRelease() {
            if (disposed || checkedRelease) return;
            checkedRelease = true;
            new Thread(() -> {
                try {
                    String version = ReleaseCheck.query(userAgent);
                    journal.record("update", "public release " + version);
                    runOnUiThread(() -> {
                        if (room == this && game != null) {
                            script("window.nightfrontRelease && window.nightfrontRelease(" +
                                    JSONObject.quote(version) + ")");
                        }
                    });
                } catch (Exception error) {
                    journal.record("update", "skipped " + error.getClass().getSimpleName());
                }
            }, "nightfront-update").start();
        }

        @JavascriptInterface public void openRelease(String version) {
            runOnUiThread(() -> {
                if (room != this || game == null) return;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(ReleaseCheck.destination(version))));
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
