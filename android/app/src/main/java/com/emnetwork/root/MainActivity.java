package com.emnetwork.root;

import android.os.Bundle;
import android.webkit.WebView;
import com.emnetwork.root.live.RootLiveActivityPlugin;
import com.emnetwork.root.push.RootPushPlugin;
import com.emnetwork.root.session.RootNativeLiveStatus;
import com.emnetwork.root.session.RootSessionPlugin;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Los plugins locales se registran antes de super.onCreate.
        registerPlugin(RootLiveActivityPlugin.class);
        registerPlugin(RootSessionPlugin.class);
        registerPlugin(RootPushPlugin.class);
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            webView.setVerticalScrollBarEnabled(false);
            webView.setHorizontalScrollBarEnabled(false);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        // live-status nativo al abrir y al volver a la app, sin esperar a que cargue la página: con mala señal puede no
        // cargar nunca (ver session/RootNativeLiveStatus.java).
        RootNativeLiveStatus liveStatus = RootNativeLiveStatus.get(this);
        liveStatus.setInForeground(true);
        liveStatus.run(false);
    }

    @Override
    public void onPause() {
        RootNativeLiveStatus.get(this).setInForeground(false);
        super.onPause();
    }
}
