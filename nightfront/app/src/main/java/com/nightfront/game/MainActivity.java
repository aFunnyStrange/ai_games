package com.nightfront.game;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/** Fullscreen, bundled game. Only the LAN transport leaves this WebView. */
public final class MainActivity extends Activity {
    private WebView game;
    private final LanLink link = new LanLink((type, data) -> runOnUiThread(() ->
        script("window.lanEvent && lanEvent(" + JSONObject.quote(type) + "," +
            JSONObject.quote(data) + ")")));

    private final class Room {
        @JavascriptInterface public void host() { link.host(); }
        @JavascriptInterface public void join(String address) { link.join(address); }
        @JavascriptInterface public void send(String json) { link.send(json); }
        @JavascriptInterface public void close() { link.close(); }
        @JavascriptInterface public void exitGame() { runOnUiThread(MainActivity.this::finish); }
    }

    @Override @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
        }
        game = new WebView(this);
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
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        game.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage msg) {
                if (msg.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                    Log.e("Nightfront", msg.sourceId() + ":" + msg.lineNumber() + " " + msg.message());
                } else if (msg.message().startsWith("[NF] ") &&
                        (getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                    Log.i("Nightfront", msg.message());
                }
                return true;
            }
        });
        game.addJavascriptInterface(new Room(), "Room");
        setContentView(game);
        immersive();
        game.loadUrl("file:///android_asset/index.html");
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
        script("window.goBack ? goBack() : Room.exitGame()");
    }

    @Override protected void onPause() {
        script("window.backgroundGame && backgroundGame()");
        game.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        game.onResume();
        script("window.foregroundGame && foregroundGame()");
    }

    @Override protected void onDestroy() {
        link.close();
        game.removeJavascriptInterface("Room");
        game.destroy();
        game = null;
        super.onDestroy();
    }
}
