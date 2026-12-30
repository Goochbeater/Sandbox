package app.route.boston;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Set;
import java.util.Map;

/**
 * Native shell. The app, the street network, the timetable and the map are all inside the APK and served to the
 * WebView from a private https origin, so planning works with no connection. Only live transit data goes over the
 * network, straight from the phone. King County Metro's open files are passed through here, because a web page may
 * not read them from another site.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net"; // reserved by Google for in-app content
    private static final int LOCATION = 1;
    private static final String KCM = "https://s3.amazonaws.com/kcm-alerts-realtime-prod/";
    private static final Set<String> KCM_FILES = Set.of("vehiclepositions.pb", "tripupdates.pb", "alerts.pb");
    private static final Map<String, String> TYPES = Map.of("html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css",
            "json", "application/json", "svg", "image/svg+xml", "png", "image/png", "woff2", "font/woff2", "webmanifest", "application/manifest+json");
    private static int revivals;        // browser-engine crashes survived since the app started
    private WebView web;
    private GeolocationPermissions.Callback askedBy;
    private String askedFor;
    private int top, bottom;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        web = new WebView(this);
        web.setBackgroundColor(night() ? 0xFF1C1F22 : 0xFFFFFFFF);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "RouteNative");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Prompts());
        web.setOnApplyWindowInsetsListener((v, in) -> { insets(in); return in; });
        setContentView(web);
        icons();
        if (state == null || web.restoreState(state) == null) web.loadUrl("https://" + HOST + "/index.html");
    }

    private boolean night() { return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; }

    private void icons() {
        if (Build.VERSION.SDK_INT >= 30) {
            int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance(night() ? 0 : m, m);
        } else if (!night()) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    /** Hand the height of the status and gesture bars to the page, which draws the map underneath them. */
    private void insets(WindowInsets in) {
        if (Build.VERSION.SDK_INT < 30) return; // older versions keep the page between the bars
        android.graphics.Insets b = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
        int ime = in.getInsets(WindowInsets.Type.ime()).bottom;
        float d = getResources().getDisplayMetrics().density;
        top = Math.round(b.top / d); bottom = Math.round(b.bottom / d);
        web.setPadding(0, 0, 0, 0);
        ((View) web.getParent()).setPadding(0, 0, 0, ime); // keep suggestions above the keyboard
        pushInsets();
    }
    private void pushInsets() { if (web != null) web.evaluateJavascript("document.documentElement.style.setProperty('--sat','" + top + "px');document.documentElement.style.setProperty('--sab','" + bottom + "px')", null); }

    @Override public void onBackPressed() { web.evaluateJavascript("!!(window.routeBack&&window.routeBack())", r -> { if (!"true".equals(r)) finish(); }); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); if (web != null) web.saveState(out); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] got) {
        super.onRequestPermissionsResult(code, p, got);
        if (code != LOCATION || askedBy == null) return;
        boolean ok = false; for (int g : got) ok |= g == PackageManager.PERMISSION_GRANTED;
        askedBy.invoke(askedFor, ok, false); askedBy = null;
    }

    private class Bridge { @JavascriptInterface public void keepAwake(boolean on) { runOnUiThread(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); } }

    private class Prompts extends WebChromeClient {
        @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
            if (!("https://" + HOST + "/").equals(origin) && !("https://" + HOST).equals(origin)) { cb.invoke(origin, false, false); return; }
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) { cb.invoke(origin, true, false); return; }
            askedBy = cb; askedFor = origin;
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, LOCATION);
        }
    }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest q) {
            Uri u = q.getUrl();
            if (!HOST.equals(u.getHost())) return null;                     // live feeds use the network
            String path = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath();
            if (path.startsWith("/live/kcm/")) return live(path.substring(10));
            String type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
            try { return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, getAssets().open("www" + path)); }
            catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", Map.of(), new ByteArrayInputStream(new byte[0])); }
        }
        /** Runs on a WebView background thread. Only the three published files, nothing else. */
        private WebResourceResponse live(String name) {
            try {
                if (!KCM_FILES.contains(name)) throw new IOException("unknown file");
                HttpURLConnection c = (HttpURLConnection) new URL(KCM + name).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(12000);
                if (c.getResponseCode() != 200) { c.disconnect(); throw new IOException("HTTP " + c.getResponseCode()); }
                return new WebResourceResponse("application/x-protobuf", null, 200, "OK", Map.of("Cache-Control", "no-store"), c.getInputStream());
            } catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 502, "Live feed unavailable", Map.of(), new ByteArrayInputStream(new byte[0])); }
        }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest q) {
            if (HOST.equals(q.getUrl().getHost())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, q.getUrl())); } catch (Exception ignored) { }
            return true;
        }
        /** The browser engine runs in its own process. If the system kills it or it crashes, start the page again instead of dying with it. */
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (revivals++ >= 3) return false;
            ((android.view.ViewGroup) v.getParent()).removeView(v); v.destroy(); web = null; recreate();
            return true;
        }
        @Override public void onPageFinished(WebView v, String url) { pushInsets(); }
    }
}
