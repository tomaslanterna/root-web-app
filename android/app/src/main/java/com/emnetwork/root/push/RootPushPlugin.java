package com.emnetwork.root.push;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;

/**
 * Le dice a la página (src/services/notifications.ts) si Firebase arrancó. Sin android/app/google-services.json el
 * plugin com.google.gms.google-services no se aplica, Firebase no se inicializa y PushNotifications.register() /
 * unregister() tiran IllegalStateException en el hilo de plugins de Capacitor: la app se cierra. La página pregunta
 * acá antes de llamarlos.
 */
@CapacitorPlugin(name = "RootPush")
public class RootPushPlugin extends Plugin {
    @PluginMethod
    public void status(PluginCall call) {
        boolean firebase;
        try {
            firebase = !FirebaseApp.getApps(getContext()).isEmpty();
        } catch (Exception e) {
            firebase = false;
        }
        JSObject res = new JSObject();
        res.put("firebase", firebase);
        call.resolve(res);
    }
}
