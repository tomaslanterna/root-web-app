package com.emnetwork.root.session;

import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.emnetwork.root.util.PluginNumbers;
import org.json.JSONObject;

/**
 * Puente con la página (src/lib/nativeSession.ts): la sesión para el código nativo, la fiesta de hoy y el último
 * live-status que pidió el nativo al abrir la app (para que la página no repita el pedido).
 */
@CapacitorPlugin(name = "RootSession")
public class RootSessionPlugin extends Plugin {
    @Override
    public void load() {
        RootNativeLiveStatus.get(getContext()).setListener(stored -> {
            try {
                notifyListeners("nativeLiveStatus", JSObject.fromJSONObject(stored));
            } catch (Exception ignored) {
                // JSON inesperado: la página pide live-status por su cuenta.
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        RootNativeLiveStatus.get(getContext()).setListener(null);
    }

    /** Solo HTTPS (HTTP solo hacia la red local, para desarrollo): el token nunca viaja en claro. */
    private static String allowedBaseUrl(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim().replaceAll("/+$", "");
        Uri uri = Uri.parse(trimmed);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost();
        if (host == null || host.isEmpty()) return null;
        if (scheme.equals("https")) return trimmed;
        boolean local = host.equals("localhost") || host.startsWith("192.168.") || host.startsWith("10.") || host.startsWith("127.");
        return scheme.equals("http") && local ? trimmed : null;
    }

    @PluginMethod
    public void setSession(PluginCall call) {
        String token = call.getString("token");
        String userId = call.getString("userId");
        String base = allowedBaseUrl(call.getString("apiBaseUrl"));
        if (token == null || token.isEmpty() || userId == null || userId.isEmpty() || base == null) {
            call.reject("Sesión inválida");
            return;
        }
        RootSessionStore.Session previous = RootSessionStore.load(getContext());
        if (previous == null || !userId.equals(previous.userId)) RootNativeLiveStatus.get(getContext()).clearState();
        RootSessionStore.save(getContext(), token, userId, call.getString("username"), base);
        JSObject res = new JSObject();
        res.put("saved", true);
        call.resolve(res);
        // Primera vez con sesión (recién se inició sesión): se corre ya.
        if (previous == null) RootNativeLiveStatus.get(getContext()).run(true);
    }

    @PluginMethod
    public void clearSession(PluginCall call) {
        RootSessionStore.clear(getContext());
        RootNativeLiveStatus.get(getContext()).clearState();
        JSObject res = new JSObject();
        res.put("cleared", true);
        call.resolve(res);
    }

    /** Lo que tiene guardado el nativo, sin el token. */
    @PluginMethod
    public void getSession(PluginCall call) {
        RootSessionStore.Session session = RootSessionStore.load(getContext());
        try {
            call.resolve(session == null ? new JSObject().put("hasSession", false) : JSObject.fromJSONObject(RootSessionStore.publicInfo(session)));
        } catch (Exception e) {
            call.reject("No se pudo leer la sesión", e);
        }
    }

    /** La fiesta de hoy con su geocerca, desde la página (por si el nativo todavía no la vio). */
    @PluginMethod
    public void armEvent(PluginCall call) {
        String eventId = call.getString("eventId");
        // Con PluginNumbers: getDouble devuelve null para un Long, y las horas en ms llegan como Long.
        Double lat = PluginNumbers.number(call, "lat");
        Double lng = PluginNumbers.number(call, "lng");
        Long startMs = PluginNumbers.epochMs(call, "startMs");
        Long endMs = PluginNumbers.epochMs(call, "endMs");
        if (eventId == null || lat == null || lng == null || startMs == null || endMs == null || endMs <= startMs) {
            call.reject("Evento inválido");
            return;
        }
        try {
            JSONObject armed = new JSONObject();
            armed.put("eventId", eventId);
            armed.put("lat", lat);
            armed.put("lng", lng);
            Double radius = PluginNumbers.number(call, "radiusMeters");
            armed.put("radiusMeters", radius == null || radius <= 0 ? 300 : radius);
            armed.put("startMs", startMs.longValue());
            armed.put("endMs", endMs.longValue());
            RootNativeLiveStatus.get(getContext()).armEvent(armed);
            call.resolve(new JSObject().put("armed", true));
        } catch (Exception e) {
            call.reject("Evento inválido", e);
        }
    }

    @PluginMethod
    public void getLastLiveStatus(PluginCall call) {
        JSONObject last = RootNativeLiveStatus.get(getContext()).lastLiveStatus();
        try {
            call.resolve(last == null ? new JSObject() : JSObject.fromJSONObject(last));
        } catch (Exception e) {
            call.resolve(new JSObject());
        }
    }
}
