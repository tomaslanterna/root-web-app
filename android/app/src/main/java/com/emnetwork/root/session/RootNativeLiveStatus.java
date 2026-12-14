package com.emnetwork.root.session;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.Looper;
import androidx.core.content.ContextCompat;
import com.emnetwork.root.live.RootLiveStepsService;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.time.OffsetDateTime;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * La fiesta sin depender de la página (equivalente de RootNativeSession.swift en iOS).
 *
 * Con mala señal la WebView a veces no carga, y sin ella no se pedía live-status, que es lo que registra tu llegada.
 * Al abrir la app (y al volver a primer plano) esto:
 *   1. pide GET /v1/app/bootstrap por su cuenta, en paralelo con la carga de la página, con el GPS si el permiso ya
 *      está dado (nunca lo pide). Trae live-status, las fiestas con "voy" de las próximas 24 h (con sus geocercas) y las
 *      puestas al día pendientes (las usa la página). Con un backend viejo (404) pide live-status como antes;
 *   2. si no hay red pero el GPS te pone dentro de la geocerca de una de esas fiestas, guarda la lectura y la manda con
 *      POST /v1/dance/arrival apenas vuelve la red (mientras la app esté viva; si no, en la próxima apertura);
 *   3. si estás en la fiesta, arranca la notificación "EN VIVO" con el servicio de pasos.
 * La puesta al día después de la fiesta la hace la página con Health Connect (el contador de pasos de Android no
 * guarda historial).
 */
public final class RootNativeLiveStatus {
    public interface Listener {
        void onLiveStatus(JSONObject stored);
    }

    private static final long MIN_INTERVAL_MS = 45_000L;
    private static final double MAX_ACCURACY_METERS = 250;
    private static final long MAX_ARRIVAL_AGE_MS = 7L * 24 * 60 * 60 * 1000;
    private static final String PREFS = "root_native_state";
    private static final String KEY_ARMED_LIST = "armedEvents";
    /** Versión anterior: una sola fiesta. Se lee si todavía no hay lista. */
    private static final String KEY_ARMED = "armedEvent";
    private static final int MAX_ARMED = 6;
    private static final String KEY_PENDING = "pendingArrival";
    private static final String KEY_LAST_STATUS = "lastLiveStatus";
    /** La última fiesta con llegada registrada: la página la usa para la puesta al día después de la fiesta. */
    private static final String KEY_ARRIVAL = "arrival";

    private static RootNativeLiveStatus instance;

    private final Context context;
    private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();
    private final AtomicBoolean running = new AtomicBoolean(false);
    private volatile long lastRunAt;
    /** El backend no tiene /v1/app/bootstrap (404): hasta que se cierre la app se usa live-status. */
    private volatile boolean bootstrapUnsupported;
    private volatile boolean inForeground;
    private volatile Listener listener;
    private ConnectivityManager.NetworkCallback networkCallback;
    private int uploadAttempt;

    private RootNativeLiveStatus(Context context) {
        this.context = context.getApplicationContext();
    }

    public static synchronized RootNativeLiveStatus get(Context context) {
        if (instance == null) instance = new RootNativeLiveStatus(context);
        return instance;
    }

    public void setListener(Listener listener) {
        this.listener = listener;
    }

    public void setInForeground(boolean value) {
        inForeground = value;
    }

    /** Al abrir la app y al volver a primer plano (MainActivity.onResume). */
    public void run(boolean force) {
        long now = System.currentTimeMillis();
        if (!force && now - lastRunAt < MIN_INTERVAL_MS) return;
        if (!running.compareAndSet(false, true)) return;
        lastRunAt = now;
        worker.execute(() -> {
            try {
                RootSessionStore.Session session = RootSessionStore.load(context);
                if (session == null) return;
                uploadPendingArrival(session);
                Location fix = currentLocation(6_000L);
                requestBootstrap(session, fix);
            } catch (RuntimeException ignored) {
                // Nunca rompe la apertura de la app: la página hace lo suyo igual.
            } finally {
                running.set(false);
            }
        });
    }

    public void clearState() {
        prefs().edit().clear().apply();
    }

    /** Agrega (o reemplaza) una fiesta con su geocerca. */
    public synchronized void armEvent(JSONObject armed) {
        String eventId = armed.optString("eventId", "");
        JSONArray next = new JSONArray();
        JSONArray current = armedEvents();
        for (int i = 0; i < current.length(); i++) {
            JSONObject item = current.optJSONObject(i);
            if (item != null && !eventId.equals(item.optString("eventId"))) next.put(item);
        }
        next.put(armed);
        saveArmed(next);
    }

    /** Las fiestas guardadas que todavía no terminaron. */
    private synchronized JSONArray armedEvents() {
        JSONArray stored = null;
        String raw = prefs().getString(KEY_ARMED_LIST, null);
        if (raw != null) {
            try {
                stored = new JSONArray(raw);
            } catch (Exception ignored) {
                stored = null;
            }
        }
        if (stored == null) {
            stored = new JSONArray();
            JSONObject legacy = readJson(KEY_ARMED);
            if (legacy != null) stored.put(legacy);
        }
        long now = System.currentTimeMillis();
        JSONArray alive = new JSONArray();
        for (int i = 0; i < stored.length(); i++) {
            JSONObject item = stored.optJSONObject(i);
            if (item != null && item.optLong("endMs", 0) >= now) alive.put(item);
        }
        return alive;
    }

    private synchronized void saveArmed(JSONArray list) {
        JSONArray trimmed = new JSONArray();
        for (int i = Math.max(0, list.length() - MAX_ARMED); i < list.length(); i++) trimmed.put(list.opt(i));
        prefs().edit().remove(KEY_ARMED).putString(KEY_ARMED_LIST, trimmed.toString()).apply();
    }

    private JSONObject armedEvent(String eventId) {
        JSONArray list = armedEvents();
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i);
            if (item != null && eventId.equals(item.optString("eventId"))) return item;
        }
        return null;
    }

    private static JSONObject armedFrom(String eventId, JSONObject event, long start, long end) throws Exception {
        JSONObject armed = new JSONObject();
        armed.put("eventId", eventId);
        armed.put("lat", event.getDouble("latitude"));
        armed.put("lng", event.getDouble("longitude"));
        armed.put("radiusMeters", event.isNull("geofenceRadiusMeters") ? 300 : event.optDouble("geofenceRadiusMeters", 300));
        armed.put("startMs", start);
        armed.put("endMs", end);
        return armed;
    }

    /** Sin endDate: inicio + 7 h, igual que el backend. */
    private static long eventEnd(JSONObject event, long start) {
        long parsedEnd = parseEventRealDate(event.optString("endDate", ""));
        return parsedEnd > start ? parsedEnd : start + 7L * 60 * 60 * 1000;
    }

    public JSONObject lastLiveStatus() {
        JSONObject last = readJson(KEY_LAST_STATUS);
        JSONObject arrival = readJson(KEY_ARRIVAL);
        if (arrival == null) return last;
        try {
            JSONObject out = last == null ? new JSONObject() : last;
            out.put("arrival", arrival);
            return out;
        } catch (Exception e) {
            return last;
        }
    }

    private void saveArrival(String userId, String eventId, long endMs) {
        try {
            JSONObject arrival = new JSONObject();
            arrival.put("userId", userId);
            arrival.put("eventId", eventId);
            arrival.put("endMs", endMs);
            prefs().edit().putString(KEY_ARRIVAL, arrival.toString()).apply();
        } catch (Exception ignored) {
            // no se guarda: la página igual lo ve si live-status trae la llegada
        }
    }

    // --- bootstrap ---

    private void requestBootstrap(RootSessionStore.Session session, Location fix) {
        if (bootstrapUnsupported) {
            requestLiveStatus(session, fix);
            return;
        }
        String query = fix != null ? "?lat=" + fix.getLatitude() + "&lng=" + fix.getLongitude() : "";
        Response response = http("GET", session, "/v1/app/bootstrap" + query, null);
        if (response.status == 404) {
            bootstrapUnsupported = true;
            requestLiveStatus(session, fix);
            return;
        }
        if (response.status == 401) {
            forgetSession();
            return;
        }
        if (response.status != 200 || response.body == null) {
            recordOfflineArrival(session, fix);
            return;
        }
        try {
            JSONObject json = new JSONObject(response.body);
            JSONObject liveStatus = json.optJSONObject("liveStatus");
            if (liveStatus == null) return;
            // El token es de otra cuenta que la guardada (no debería pasar): el nativo no mezcla datos.
            String userId = json.optString("userId", "");
            if (!userId.isEmpty() && !userId.equals(session.userId)) {
                forgetSession();
                return;
            }
            armUpcoming(json.optJSONArray("upcoming"));
            JSONArray catchUp = json.optJSONArray("catchUp");
            handleLiveStatus(liveStatus, session, fix, catchUp != null ? catchUp : new JSONArray());
        } catch (Exception ignored) {
            // Respuesta inesperada: la página pide live-status por su cuenta.
        }
    }

    private void forgetSession() {
        // El token venció o se cerró la sesión en otro lado: el nativo deja de usarlo.
        RootSessionStore.clear(context);
        clearState();
    }

    /**
     * Guarda las geocercas de las fiestas con "voy" de las próximas 24 h (también las que empiezan después de
     * medianoche): si en el lugar no hay red, la llegada se registra igual. Reemplaza a lo guardado.
     */
    private void armUpcoming(JSONArray upcoming) {
        JSONArray list = new JSONArray();
        if (upcoming != null) {
            for (int i = 0; i < upcoming.length(); i++) {
                JSONObject item = upcoming.optJSONObject(i);
                if (item == null || item.isNull("latitude") || item.isNull("longitude")) continue;
                String eventId = item.optString("id", "");
                long start = parseEventRealDate(item.optString("date", ""));
                if (eventId.isEmpty() || start <= 0) continue;
                try {
                    list.put(armedFrom(eventId, item, start, eventEnd(item, start)));
                } catch (Exception ignored) {
                    // fiesta con datos inválidos: se saltea
                }
            }
        }
        saveArmed(list);
    }

    // --- live-status (backend sin bootstrap) ---

    private void requestLiveStatus(RootSessionStore.Session session, Location fix) {
        String query = fix != null
            ? "lat=" + fix.getLatitude() + "&lng=" + fix.getLongitude()
            : "lat=0&lng=0&hasLocation=false";
        Response response = http("GET", session, "/v1/events/live-status?" + query, null);
        if (response.status == 401) {
            forgetSession();
            return;
        }
        if (response.status != 200 || response.body == null) {
            // Sin red o el backend no respondió: si el GPS te pone en tu fiesta de hoy, se guarda la lectura.
            recordOfflineArrival(session, fix);
            return;
        }
        try {
            handleLiveStatus(new JSONObject(response.body), session, fix, null);
        } catch (Exception ignored) {
            // Respuesta inesperada: la página la vuelve a pedir.
        }
    }

    private void handleLiveStatus(JSONObject json, RootSessionStore.Session session, Location fix, JSONArray catchUp) throws Exception {
        long now = System.currentTimeMillis();
        JSONObject stored = new JSONObject();
        stored.put("status", json);
        stored.put("at", now);
        stored.put("userId", session.userId);
        // La página usa la lista para no pedir GET /v1/dance/catch-up otra vez.
        if (catchUp != null) stored.put("catchUp", catchUp);
        if (fix != null) {
            JSONObject f = new JSONObject();
            f.put("lat", fix.getLatitude());
            f.put("lng", fix.getLongitude());
            f.put("accuracy", fix.hasAccuracy() ? fix.getAccuracy() : 0);
            f.put("at", fix.getTime());
            stored.put("fix", f);
        }
        prefs().edit().putString(KEY_LAST_STATUS, stored.toString()).apply();
        Listener l = listener;
        if (l != null) l.onLiveStatus(stored);

        if (!json.optBoolean("isLive", false)) return;
        JSONObject event = json.optJSONObject("event");
        if (event == null) return;
        String eventId = event.optString("id", "");
        long start = parseEventRealDate(event.optString("date", ""));
        if (eventId.isEmpty() || start <= 0) return;
        long end = eventEnd(event, start);

        if (!event.isNull("latitude") && !event.isNull("longitude")) {
            armEvent(armedFrom(eventId, event, start, end));
        }

        if (!json.isNull("arrivedAt") && !json.optString("arrivedAt", "").isEmpty()) {
            saveArrival(session.userId, eventId, end);
        }

        if (json.optBoolean("isAtVenue", false) && now >= start && now <= end && inForeground) {
            long countFrom = parseInstant(json.optString("countFrom", ""));
            String title = event.optString("title", "Evento Root");
            String banner = event.isNull("bannerUrl") ? null : event.optString("bannerUrl", null);
            RootLiveStepsService.startDancingFromNative(
                context, eventId, title, startHourLabel(start), json.optInt("userSteps", 0),
                countFrom > 0 ? countFrom : start, banner, end
            );
        }
    }

    // --- llegada sin conexión ---

    private void recordOfflineArrival(RootSessionStore.Session session, Location fix) {
        if (fix == null || !fix.hasAccuracy() || fix.getAccuracy() > MAX_ACCURACY_METERS) return;
        try {
            long observed = fix.getTime();
            // La primera fiesta en curso cuya geocerca te contiene.
            JSONObject armed = null;
            JSONArray list = armedEvents();
            for (int i = 0; i < list.length() && armed == null; i++) {
                JSONObject item = list.optJSONObject(i);
                if (item == null || observed < item.getLong("startMs") || observed > item.getLong("endMs")) continue;
                float[] distance = new float[1];
                Location.distanceBetween(fix.getLatitude(), fix.getLongitude(), item.getDouble("lat"), item.getDouble("lng"), distance);
                if (distance[0] <= item.optDouble("radiusMeters", 300)) armed = item;
            }
            if (armed == null) return;
            JSONObject existing = readJson(KEY_PENDING);
            // Se queda la primera lectura adentro: la más temprana es la que más pasos habilita.
            if (existing != null && armed.getString("eventId").equals(existing.optString("eventId"))
                && session.userId.equals(existing.optString("userId"))) {
                return;
            }
            JSONObject pending = new JSONObject();
            pending.put("userId", session.userId);
            pending.put("eventId", armed.getString("eventId"));
            pending.put("lat", fix.getLatitude());
            pending.put("lng", fix.getLongitude());
            pending.put("accuracy", fix.getAccuracy());
            pending.put("observedAt", observed);
            prefs().edit().putString(KEY_PENDING, pending.toString()).apply();
            uploadAttempt = 0;
            watchNetwork();
            scheduleRetry();
        } catch (Exception ignored) {
            // Datos guardados inválidos: no se registra nada.
        }
    }

    /** true si ya no queda nada pendiente. */
    private boolean uploadPendingArrival(RootSessionStore.Session session) {
        JSONObject pending = readJson(KEY_PENDING);
        if (pending == null) return true;
        try {
            long observed = pending.getLong("observedAt");
            if (!session.userId.equals(pending.optString("userId")) || System.currentTimeMillis() - observed > MAX_ARRIVAL_AGE_MS) {
                prefs().edit().remove(KEY_PENDING).apply();
                return true;
            }
            JSONObject body = new JSONObject();
            body.put("eventId", pending.getString("eventId"));
            body.put("lat", pending.getDouble("lat"));
            body.put("lng", pending.getDouble("lng"));
            body.put("accuracy", pending.getDouble("accuracy"));
            body.put("observedAt", iso(observed));
            Response response = http("POST", session, "/v1/dance/arrival", body.toString());
            if (response.status == 200 || response.status == 400 || response.status == 422) {
                // Guardada, o el backend dice que esa lectura no sirve: no se reintenta.
                prefs().edit().remove(KEY_PENDING).apply();
                if (response.status == 200) {
                    lastRunAt = 0; // el próximo live-status ya trae la llegada
                    JSONObject armed = armedEvent(pending.getString("eventId"));
                    if (armed != null) {
                        saveArrival(session.userId, pending.getString("eventId"), armed.optLong("endMs"));
                    }
                }
                return true;
            }
            if (response.status == 401) {
                forgetSession();
                return true;
            }
        } catch (Exception ignored) {
            prefs().edit().remove(KEY_PENDING).apply();
            return true;
        }
        return false;
    }

    private void retryUpload() {
        RootSessionStore.Session session = RootSessionStore.load(context);
        if (session == null || uploadPendingArrival(session)) {
            unwatchNetwork();
            return;
        }
        scheduleRetry();
    }

    /** 30 s, 1, 2, 4… hasta 15 min entre intentos, mientras la app siga viva. */
    private void scheduleRetry() {
        long delay = Math.min(15L * 60_000L, 30_000L << Math.min(uploadAttempt, 5));
        uploadAttempt++;
        worker.schedule(this::retryUpload, delay, TimeUnit.MILLISECONDS);
    }

    /** Apenas vuelve la red se intenta de nuevo, sin esperar el próximo reintento. */
    private synchronized void watchNetwork() {
        if (networkCallback != null) return;
        ConnectivityManager cm = context.getSystemService(ConnectivityManager.class);
        if (cm == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network network) {
                worker.execute(RootNativeLiveStatus.this::retryUpload);
            }
        };
        try {
            cm.registerDefaultNetworkCallback(networkCallback);
        } catch (RuntimeException e) {
            networkCallback = null;
        }
    }

    private synchronized void unwatchNetwork() {
        if (networkCallback == null) return;
        ConnectivityManager cm = context.getSystemService(ConnectivityManager.class);
        try {
            if (cm != null) cm.unregisterNetworkCallback(networkCallback);
        } catch (RuntimeException ignored) {
            // ya no estaba registrado
        }
        networkCallback = null;
    }

    // --- ubicación (solo si el permiso ya está dado; nunca se pide acá) ---

    private Location currentLocation(long timeoutMs) {
        boolean fine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!fine && !coarse) return null;
        LocationManager lm = context.getSystemService(LocationManager.class);
        if (lm == null) return null;
        String provider = pickProvider(lm, fine);
        if (provider == null) return recentLastKnown(lm);
        final AtomicReference<Location> result = new AtomicReference<>();
        final CountDownLatch latch = new CountDownLatch(1);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                CancellationSignal cancel = new CancellationSignal();
                // El callback va al hilo principal: este hilo (worker) queda esperando el latch.
                lm.getCurrentLocation(provider, cancel, ContextCompat.getMainExecutor(context), location -> {
                    result.set(location);
                    latch.countDown();
                });
                if (!latch.await(timeoutMs, TimeUnit.MILLISECONDS)) cancel.cancel();
            } else {
                LocationListener single = location -> {
                    result.set(location);
                    latch.countDown();
                };
                lm.requestSingleUpdate(provider, single, Looper.getMainLooper());
                if (!latch.await(timeoutMs, TimeUnit.MILLISECONDS)) lm.removeUpdates(single);
            }
        } catch (SecurityException | IllegalArgumentException | InterruptedException e) {
            // Sin permiso o proveedor apagado: se usa la última lectura del sistema.
        }
        Location fresh = result.get();
        return fresh != null ? fresh : recentLastKnown(lm);
    }

    private static String pickProvider(LocationManager lm, boolean fine) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && lm.hasProvider(LocationManager.FUSED_PROVIDER)
            && lm.isProviderEnabled(LocationManager.FUSED_PROVIDER)) {
            return LocationManager.FUSED_PROVIDER;
        }
        if (fine && lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) return LocationManager.GPS_PROVIDER;
        if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) return LocationManager.NETWORK_PROVIDER;
        return null;
    }

    /** Adentro de un boliche el GPS tarda: la última lectura del sistema si es de hace menos de 2 minutos. */
    private static Location recentLastKnown(LocationManager lm) {
        Location best = null;
        for (String provider : lm.getProviders(true)) {
            try {
                Location l = lm.getLastKnownLocation(provider);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            } catch (SecurityException ignored) {
                // proveedor sin permiso
            }
        }
        return best != null && System.currentTimeMillis() - best.getTime() < 120_000L ? best : null;
    }

    // --- HTTP ---

    private static final class Response {
        final int status;
        final String body;

        Response(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    private Response http(String method, RootSessionStore.Session session, String path, String jsonBody) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(session.apiBaseUrl + path).openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(8_000);
            conn.setReadTimeout(12_000);
            conn.setRequestProperty("Authorization", "Bearer " + session.token);
            conn.setRequestProperty("Accept", "application/json");
            if (jsonBody != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = conn.getOutputStream()) {
                    out.write(jsonBody.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = conn.getResponseCode();
            InputStream in = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String body = null;
            if (in != null) {
                try (InputStream stream = in; ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[8192];
                    int read;
                    while ((read = stream.read(chunk)) != -1 && buffer.size() < 512 * 1024) buffer.write(chunk, 0, read);
                    body = buffer.toString("UTF-8");
                }
            }
            return new Response(status, body);
        } catch (Exception e) {
            return new Response(0, null);
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // --- fechas (mismas reglas que src/hooks/useDanceSync.ts) ---

    /** En la DB la hora de la fiesta es la hora local nominal: se toma sin la zona y se interpreta en -03:00. */
    static long parseEventRealDate(String raw) {
        if (raw == null || raw.length() < 19) return -1;
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            f.setTimeZone(TimeZone.getTimeZone("GMT-03:00"));
            Date d = f.parse(raw.replace(' ', 'T').substring(0, 19));
            return d == null ? -1 : d.getTime();
        } catch (Exception e) {
            return -1;
        }
    }

    static long parseInstant(String raw) {
        if (raw == null || raw.isEmpty()) return -1;
        try {
            return OffsetDateTime.parse(raw).toInstant().toEpochMilli();
        } catch (Exception e) {
            return -1;
        }
    }

    private static String iso(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(ms));
    }

    private static String startHourLabel(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("HH:mm", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("America/Argentina/Buenos_Aires"));
        return f.format(new Date(ms));
    }

    private SharedPreferences prefs() {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private JSONObject readJson(String key) {
        String raw = prefs().getString(key, null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }
}
