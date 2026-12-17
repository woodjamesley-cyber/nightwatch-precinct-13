package com.nightwatch.precinct13;

import android.os.Build;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private MouseBridge mouseBridge;

    private void applyImmersive() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View decor = getWindow().getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), decor);
        controller.hide(WindowInsetsCompat.Type.systemBars());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersive();
        } else if (mouseBridge != null) {
            mouseBridge.releaseCaptureNow();
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        // Re-enter immersive mode after dialogs, the keyboard or a pause/resume cycle.
        applyImmersive();
    }

    @Override
    public void onPause() {
        if (mouseBridge != null) mouseBridge.releaseCaptureNow();
        super.onPause();
    }

    @Override
    public void onDestroy() {
        if (mouseBridge != null) mouseBridge.releaseCaptureNow();
        super.onDestroy();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Full-screen game window that stays awake while playing. Portrait and landscape are both supported.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersive();

        // Android WebView has no Pointer Lock API. Use View pointer capture to lock and hide the mouse,
        // then forward relative motion and button changes to the game through window.NwMouse.
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            // Stop WebView zoom/scroll from fighting touch controls. Keep the default
            // hardware-accelerated WebGL path (an explicit LAYER_TYPE_HARDWARE can hurt WebGL).
            webView.setBackgroundColor(0xFF8FD3FF);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);
            webView.getSettings().setSupportZoom(false);
            webView.getSettings().setBuiltInZoomControls(false);
            webView.getSettings().setDisplayZoomControls(false);
            mouseBridge = new MouseBridge(webView);
            webView.addJavascriptInterface(mouseBridge, "NwMouse");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                webView.setOnCapturedPointerListener((view, event) -> {
                    mouseBridge.onCapturedPointer(event);
                    return true;
                });
            }
        }

        // Hardware Back: pause/resume in play, step back through menus, exit only from the home screen.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) { finish(); return; }
                webView.evaluateJavascript(
                    "(function(){try{return !!(window.__nwBack && window.__nwBack());}catch(e){return false;}})()",
                    value -> {
                        if (!"true".equals(value)) finish();
                    }
                );
            }
        });
    }

    private static final class MouseBridge {
        private final WebView webView;
        private boolean captureNotified = false;
        private boolean lastCaptureNotified = false;
        private boolean buttonsInitialized = false;
        private int lastButtons = 0;

        MouseBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public boolean isSupported() {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;
        }

        @JavascriptInterface
        public void requestCapture() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
            try {
                webView.post(() -> {
                    captureNotified = false;
                    buttonsInitialized = false;
                    lastButtons = 0;
                    try {
                        webView.requestFocus();
                        webView.requestPointerCapture();
                    } catch (Throwable ignored) {
                        notifyCapture(false, true);
                        return;
                    }
                    webView.postDelayed(() -> {
                        boolean captured = false;
                        try { captured = webView.hasPointerCapture(); } catch (Throwable ignored) { }
                        notifyCapture(captured, true);
                    }, 80);
                });
            } catch (Throwable ignored) { }
        }

        @JavascriptInterface
        public void releaseCapture() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
            try {
                webView.post(this::releaseCaptureNow);
            } catch (Throwable ignored) { }
        }

        // Called on the UI thread from releaseCapture(), onPause(), onDestroy() and focus loss.
        private void releaseCaptureNow() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
            try {
                if (webView.hasPointerCapture()) webView.releasePointerCapture();
            } catch (Throwable ignored) { }
            buttonsInitialized = false;
            lastButtons = 0;
            notifyCapture(false, false);
        }

        void onCapturedPointer(MotionEvent event) {
            if (event == null) return;
            notifyCapture(true, false);

            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_MOVE || action == MotionEvent.ACTION_HOVER_MOVE) {
                float dx = 0f, dy = 0f;
                int history = event.getHistorySize();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    dx += event.getAxisValue(MotionEvent.AXIS_RELATIVE_X);
                    dy += event.getAxisValue(MotionEvent.AXIS_RELATIVE_Y);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                    for (int i = 0; i < history; i++) {
                        dx += event.getHistoricalAxisValue(MotionEvent.AXIS_RELATIVE_X, i);
                        dy += event.getHistoricalAxisValue(MotionEvent.AXIS_RELATIVE_Y, i);
                    }
                }
                if (dx == 0f && dy == 0f) {
                    for (int i = 0; i < history; i++) {
                        dx += event.getHistoricalX(i);
                        dy += event.getHistoricalY(i);
                    }
                    dx += event.getX();
                    dy += event.getY();
                }
                if (dx != 0f || dy != 0f) sendMove(dx, dy);
            }

            int state = event.getButtonState();
            if (!buttonsInitialized) {
                buttonsInitialized = true;
                // A move may still carry the click that requested capture; do not turn it into a game click.
                // A button action as the first event is a real press and must be forwarded.
                lastButtons = (action == MotionEvent.ACTION_MOVE || action == MotionEvent.ACTION_HOVER_MOVE) ? state : 0;
            }
            int changed = state ^ lastButtons;
            if (changed != 0) {
                if ((changed & MotionEvent.BUTTON_PRIMARY) != 0) {
                    sendButton(0, (state & MotionEvent.BUTTON_PRIMARY) != 0);
                }
                if ((changed & MotionEvent.BUTTON_SECONDARY) != 0) {
                    sendButton(2, (state & MotionEvent.BUTTON_SECONDARY) != 0);
                }
                if ((changed & MotionEvent.BUTTON_TERTIARY) != 0) {
                    sendButton(1, (state & MotionEvent.BUTTON_TERTIARY) != 0);
                }
                lastButtons = state;
            }
        }

        private void sendMove(float dx, float dy) {
            String js = "window.__nwMouseMove&&window.__nwMouseMove("
                + Float.toString(dx) + "," + Float.toString(dy) + ")";
            try { webView.evaluateJavascript(js, null); } catch (Throwable ignored) { }
        }

        private void sendButton(int button, boolean down) {
            String js = "window.__nwMouseButton&&window.__nwMouseButton("
                + button + "," + (down ? "true" : "false") + ")";
            try { webView.evaluateJavascript(js, null); } catch (Throwable ignored) { }
        }

        private void notifyCapture(boolean active, boolean force) {
            if (!force && captureNotified && lastCaptureNotified == active) return;
            captureNotified = true;
            lastCaptureNotified = active;
            String js = "window.__nwMouseCapture&&window.__nwMouseCapture(" + (active ? "true" : "false") + ")";
            try { webView.evaluateJavascript(js, null); } catch (Throwable ignored) { }
        }
    }
}
