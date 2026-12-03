package com.ghtermux.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.ghtermux.shared.logger.Logger;
import com.ghtermux.shared.termux.TermuxConstants;
import com.ghtermux.shared.termux.TermuxConstants.TERMUX_APP.TERMUX_SERVICE;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Layar utama Ghpanel: menampilkan panel (http://localhost:PORT) di WebView.
 * Terminal tetap ada lewat tombol {@code >_}. Kalau panel belum disetup, langsung buka terminal
 * (bootstrap + setup berjalan di sana).
 */
public class PanelActivity extends Activity {

    private static final String LOG_TAG = "PanelActivity";
    private static final int REQ_FILE = 4711;

    private static final int C_BG = 0xFF0A0A0A;
    private static final int C_ELEVATED = 0xFF141414;
    private static final int C_BORDER = 0xFF2A2A2A;
    private static final int C_TEXT = 0xFFFFFFFF;
    private static final int C_MUTED = 0x99FFFFFF;
    private static final int C_ACCENT = 0xFF8FD39A;

    private static final String HOME = TermuxConstants.TERMUX_HOME_DIR_PATH;
    private static final String PANEL_DIR = HOME + "/ghpanel";

    private FrameLayout mRoot;
    private WebView mWeb;
    private LinearLayout mOverlay;
    private TextView mOverlayTitle;
    private TextView mOverlayHint;
    private TextView mFab;

    private volatile int mGen = 0;
    private volatile boolean mDestroyed = false;
    private boolean mLoaded = false;
    private ValueCallback<Uri[]> mFileCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (!isReady()) {
            // Pertama kali: bootstrap, pasang alat, dan setup jalan di terminal.
            openTerminal();
            finish();
            return;
        }

        getWindow().setStatusBarColor(C_BG);
        getWindow().setNavigationBarColor(C_BG);
        buildUi();
        startAndWait();
    }

    private boolean isReady() {
        return new File(PANEL_DIR, ".setup-done").isFile()
            && new File(PANEL_DIR, "server.js").isFile()
            && new File(TermuxConstants.TERMUX_BIN_PREFIX_DIR_PATH, "ghpanel").isFile();
    }

    private void openTerminal() {
        Intent i = new Intent(this, TermuxActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
    }

    // ---------------------------------------------------------------- UI

    @SuppressLint("SetJavaScriptEnabled")
    private void buildUi() {
        mRoot = new FrameLayout(this);
        mRoot.setBackgroundColor(C_BG);

        mWeb = new WebView(this);
        mWeb.setBackgroundColor(C_BG);
        WebSettings ws = mWeb.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        mWeb.setWebViewClient(new PanelClient());
        mWeb.setWebChromeClient(new PanelChrome());
        mRoot.addView(mWeb, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Layar tunggu / error
        mOverlay = new LinearLayout(this);
        mOverlay.setOrientation(LinearLayout.VERTICAL);
        mOverlay.setGravity(Gravity.CENTER);
        mOverlay.setBackgroundColor(C_BG);
        mOverlay.setPadding(dp(28), dp(28), dp(28), dp(28));
        mOverlay.setClickable(true);

        TextView logo = new TextView(this);
        logo.setText("Ghpanel");
        logo.setTextColor(C_TEXT);
        logo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 26);
        logo.setTypeface(Typeface.DEFAULT_BOLD);
        logo.setGravity(Gravity.CENTER);
        mOverlay.addView(logo);

        mOverlayTitle = new TextView(this);
        mOverlayTitle.setTextColor(C_ACCENT);
        mOverlayTitle.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        mOverlayTitle.setTypeface(Typeface.MONOSPACE);
        mOverlayTitle.setGravity(Gravity.CENTER);
        mOverlayTitle.setPadding(0, dp(18), 0, dp(6));
        mOverlay.addView(mOverlayTitle);

        mOverlayHint = new TextView(this);
        mOverlayHint.setTextColor(C_MUTED);
        mOverlayHint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        mOverlayHint.setTypeface(Typeface.MONOSPACE);
        mOverlayHint.setGravity(Gravity.CENTER);
        mOverlay.addView(mOverlayHint);

        TextView term = pill("Buka Terminal", C_TEXT);
        term.setOnClickListener(v -> openTerminal());
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tlp.topMargin = dp(22);
        mOverlay.addView(term, tlp);

        TextView retry = pill("Coba lagi", C_ACCENT);
        retry.setOnClickListener(v -> startAndWait());
        LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        rlp.topMargin = dp(10);
        mOverlay.addView(retry, rlp);

        mRoot.addView(mOverlay, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Tombol terminal melayang (bisa digeser)
        mFab = new TextView(this);
        mFab.setText(">_");
        mFab.setTextColor(C_ACCENT);
        mFab.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        mFab.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        mFab.setGravity(Gravity.CENTER);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(C_ELEVATED);
        bg.setStroke(dp(1), C_BORDER);
        mFab.setBackground(bg);
        mFab.setAlpha(0.92f);
        mFab.setElevation(dp(6));
        FrameLayout.LayoutParams flp = new FrameLayout.LayoutParams(dp(44), dp(44),
            Gravity.BOTTOM | Gravity.END);
        flp.setMargins(0, 0, dp(14), dp(90));
        mRoot.addView(mFab, flp);
        mFab.setOnTouchListener(new DragClickListener());

        setContentView(mRoot);
    }

    private TextView pill(String text, int color) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextColor(color);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(22), dp(10), dp(22), dp(10));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(10));
        bg.setColor(C_ELEVATED);
        bg.setStroke(dp(1), C_BORDER);
        t.setBackground(bg);
        return t;
    }

    private int dp(int v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v,
            getResources().getDisplayMetrics());
    }

    private void showOverlay(String title, String hint, boolean showActions) {
        mOverlayTitle.setText(title);
        mOverlayHint.setText(hint);
        for (int i = 3; i < mOverlay.getChildCount(); i++)
            mOverlay.getChildAt(i).setVisibility(showActions ? View.VISIBLE : View.GONE);
        mOverlay.setVisibility(View.VISIBLE);
        mFab.setVisibility(View.GONE);
    }

    private void hideOverlay() {
        mOverlay.setVisibility(View.GONE);
        mFab.setVisibility(View.VISIBLE);
    }

    // ---------------------------------------------------------------- server

    private int readPort() {
        File env = new File(PANEL_DIR, ".env");
        if (env.isFile()) {
            try (BufferedReader r = new BufferedReader(new FileReader(env))) {
                String line;
                while ((line = r.readLine()) != null) {
                    line = line.trim();
                    if (line.startsWith("PORT=")) {
                        String v = line.substring(5).trim().replace("\"", "").replace("'", "");
                        int p = Integer.parseInt(v);
                        if (p > 0 && p < 65536) return p;
                    }
                }
            } catch (Exception ignored) {
                // pakai default
            }
        }
        return 3000;
    }

    private String panelUrl() {
        return "http://localhost:" + readPort();
    }

    private boolean ping() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("http://127.0.0.1:" + readPort() + "/").openConnection();
            c.setConnectTimeout(1500);
            c.setReadTimeout(2500);
            c.setInstanceFollowRedirects(false);
            c.getResponseCode();
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    /** Minta TermuxService menjalankan `ghpanel start` di latar belakang. */
    private void sendStartCommand() {
        try {
            Uri exe = new Uri.Builder().scheme(TERMUX_SERVICE.URI_SCHEME_SERVICE_EXECUTE)
                .path(TermuxConstants.TERMUX_BIN_PREFIX_DIR_PATH + "/ghpanel").build();
            Intent i = new Intent(TERMUX_SERVICE.ACTION_SERVICE_EXECUTE, exe);
            i.setClass(this, TermuxService.class);
            i.putExtra(TERMUX_SERVICE.EXTRA_ARGUMENTS, new String[]{"start"});
            i.putExtra(TERMUX_SERVICE.EXTRA_WORKDIR, HOME);
            i.putExtra(TERMUX_SERVICE.EXTRA_BACKGROUND, true);
            i.putExtra(TERMUX_SERVICE.EXTRA_COMMAND_LABEL, "ghpanel start");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) startForegroundService(i);
            else startService(i);
        } catch (Exception e) {
            Logger.logStackTraceWithMessage(LOG_TAG, "Gagal menjalankan ghpanel start", e);
        }
    }

    /** Nyalakan panel kalau belum jalan, tunggu sampai menjawab, lalu muat di WebView. */
    private void startAndWait() {
        final int gen = ++mGen;
        mLoaded = false;
        showOverlay("Menyalakan panel...", "Tunggu sebentar.", false);
        new Thread(() -> {
            if (!ping()) sendStartCommand();
            long end = System.currentTimeMillis() + 60000L;
            while (System.currentTimeMillis() < end && gen == mGen && !mDestroyed) {
                if (ping()) {
                    runOnUiThread(() -> {
                        if (gen != mGen || mDestroyed) return;
                        hideOverlay();
                        mLoaded = true;
                        mWeb.loadUrl(panelUrl());
                    });
                    return;
                }
                try {
                    Thread.sleep(1500);
                } catch (InterruptedException e) {
                    return;
                }
            }
            if (gen == mGen && !mDestroyed) {
                runOnUiThread(() -> showOverlay("Panel belum menjawab",
                    "Buka Terminal lalu ketik: ghpanel log", true));
            }
        }, "ghpanel-wait").start();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (mLoaded && !mDestroyed) {
            // Kalau panel mati selagi app di latar, nyalakan lagi.
            new Thread(() -> {
                if (!ping()) runOnUiThread(this::startAndWait);
            }, "ghpanel-check").start();
        }
    }

    @Override
    protected void onDestroy() {
        mDestroyed = true;
        mGen++;
        if (mWeb != null) {
            mRoot.removeView(mWeb);
            mWeb.destroy();
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (mWeb != null && mOverlay.getVisibility() != View.VISIBLE && mWeb.canGoBack()) {
            mWeb.goBack();
        } else {
            moveTaskToBack(true); // panel tetap jalan di latar
        }
    }

    // ---------------------------------------------------------------- WebView

    private boolean isInternalHost(String host) {
        if (host == null) return false;
        return host.equals("localhost") || host.equals("127.0.0.1")
            || host.equals("github.com") || host.endsWith(".github.com");
    }

    private boolean handleUrl(String url) {
        Uri u = Uri.parse(url);
        if (isInternalHost(u.getHost())) return false; // tetap di WebView (termasuk login GitHub)
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException ignored) {
            // tidak ada app pembuka
        }
        return true;
    }

    private class PanelClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return handleUrl(url);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, android.webkit.WebResourceRequest request) {
            return handleUrl(request.getUrl().toString());
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
            if (failingUrl != null && failingUrl.startsWith(panelUrl()) && mLoaded) {
                runOnUiThread(PanelActivity.this::startAndWait); // panel mati, nyalakan lagi
            }
        }
    }

    private class PanelChrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (mFileCallback != null) mFileCallback.onReceiveValue(null);
            mFileCallback = callback;
            try {
                startActivityForResult(params.createIntent(), REQ_FILE);
            } catch (ActivityNotFoundException e) {
                mFileCallback = null;
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (mFileCallback != null) {
                mFileCallback.onReceiveValue(
                    WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                mFileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    // ---------------------------------------------------------------- tombol geser

    private class DragClickListener implements View.OnTouchListener {
        private float downRawX, downRawY, startX, startY;
        private boolean moved;

        @Override
        public boolean onTouch(View v, MotionEvent e) {
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    downRawX = e.getRawX();
                    downRawY = e.getRawY();
                    startX = v.getX();
                    startY = v.getY();
                    moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE: {
                    float dx = e.getRawX() - downRawX;
                    float dy = e.getRawY() - downRawY;
                    if (Math.abs(dx) > dp(6) || Math.abs(dy) > dp(6)) moved = true;
                    if (moved) {
                        float nx = Math.max(0, Math.min(mRoot.getWidth() - v.getWidth(), startX + dx));
                        float ny = Math.max(0, Math.min(mRoot.getHeight() - v.getHeight(), startY + dy));
                        v.setX(nx);
                        v.setY(ny);
                    }
                    return true;
                }
                case MotionEvent.ACTION_UP:
                    if (!moved) openTerminal();
                    return true;
                default:
                    return false;
            }
        }
    }
}
