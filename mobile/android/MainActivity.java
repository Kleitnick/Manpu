package local.personal.manpu;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.IOException;

public class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    private WebView web;
    private FrameLayout root;
    private View video;
    private WebChromeClient.CustomViewCallback closeVideo;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xff070708);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        web = new WebView(this);
        web.setBackgroundColor(0xff070708);
        root.addView(web);
        setContentView(root);
        if (android.os.Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                if (!url.startsWith(ORIGIN)) return null;
                String name = url.substring(ORIGIN.length());
                if (name.matches("[a-zA-Z0-9._-]+")) {
                    String mime = name.endsWith(".js") ? "application/javascript" :
                        name.endsWith(".css") ? "text/css" : name.endsWith(".png") ? "image/png" :
                        name.endsWith(".woff2") ? "font/woff2" : name.endsWith(".webmanifest") ?
                        "application/manifest+json" : "text/html";
                    try { return new WebResourceResponse(mime, mime.startsWith("text/") || mime.startsWith("application/") ? "UTF-8" : null, getAssets().open(name)); }
                    catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "utf-8", null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"https".equals(uri.getScheme())) return true;
                if (!request.isForMainFrame()) return false;
                if (request.hasGesture() && uri.getHost() != null &&
                    uri.getHost().matches("(ru[.])?yummyani[.]me|shikimori[.]io|kg-portal[.]ru|animag[.]ru")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException ignored) {}
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (video != null) { callback.onCustomViewHidden(); return; }
                video = view;
                closeVideo = callback;
                root.addView(video, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
            }
            @Override public void onHideCustomView() { exitVideo(); }
        });
        web.loadUrl(ORIGIN + "index.html");
    }
    private void exitVideo() {
        if (video == null) return;
        root.removeView(video);
        video = null;
        web.setVisibility(View.VISIBLE);
        closeVideo.onCustomViewHidden();
        closeVideo = null;
    }
    @Override public void onBackPressed() {
        if (video != null) { exitVideo(); return; }
        web.evaluateJavascript("window.manpuBack?.()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { root.removeView(web); web.destroy(); super.onDestroy(); }
}
