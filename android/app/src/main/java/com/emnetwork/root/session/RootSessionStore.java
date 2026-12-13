package com.emnetwork.root.session;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Sesión de la cuenta para el código nativo: token, id, email, usuario y URL del backend. La pasa la página con
 * RootSession.setSession (src/lib/nativeSession.ts). Se guarda cifrada con una clave del Android Keystore (AES-GCM),
 * que nunca sale del teléfono; sin respaldo en la nube (allowBackup=false).
 */
public final class RootSessionStore {
    public static final class Session {
        public final String token;
        public final String userId;
        public final String email;
        public final String username;
        public final String apiBaseUrl;

        Session(String token, String userId, String email, String username, String apiBaseUrl) {
            this.token = token;
            this.userId = userId;
            this.email = email;
            this.username = username;
            this.apiBaseUrl = apiBaseUrl;
        }
    }

    private static final String PREFS = "root_native_session";
    private static final String KEY_BLOB = "session";
    private static final String KEY_ALIAS = "root_native_session_key";
    private static final Object LOCK = new Object();
    private static Session cached;
    private static boolean loaded;

    private RootSessionStore() {}

    public static Session load(Context context) {
        synchronized (LOCK) {
            if (loaded) return cached;
            loaded = true;
            cached = null;
            String blob = prefs(context).getString(KEY_BLOB, null);
            if (blob == null) return null;
            try {
                byte[] raw = Base64.decode(blob, Base64.NO_WRAP);
                byte[] iv = new byte[12];
                System.arraycopy(raw, 0, iv, 0, 12);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
                byte[] plain = cipher.doFinal(raw, 12, raw.length - 12);
                JSONObject json = new JSONObject(new String(plain, StandardCharsets.UTF_8));
                cached = new Session(
                    json.getString("token"), json.getString("userId"),
                    json.optString("email", null), json.optString("username", null), json.getString("apiBaseUrl")
                );
            } catch (Exception e) {
                // Clave perdida o datos corruptos: se descarta y la página la vuelve a pasar al cargar.
                prefs(context).edit().remove(KEY_BLOB).apply();
            }
            return cached;
        }
    }

    public static void save(Context context, String token, String userId, String email, String username, String apiBaseUrl) {
        synchronized (LOCK) {
            try {
                JSONObject json = new JSONObject();
                json.put("token", token);
                json.put("userId", userId);
                if (email != null) json.put("email", email);
                if (username != null) json.put("username", username);
                json.put("apiBaseUrl", apiBaseUrl);
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, key());
                byte[] iv = cipher.getIV();
                byte[] encrypted = cipher.doFinal(json.toString().getBytes(StandardCharsets.UTF_8));
                byte[] out = new byte[iv.length + encrypted.length];
                System.arraycopy(iv, 0, out, 0, iv.length);
                System.arraycopy(encrypted, 0, out, iv.length, encrypted.length);
                prefs(context).edit().putString(KEY_BLOB, Base64.encodeToString(out, Base64.NO_WRAP)).apply();
                cached = new Session(token, userId, email, username, apiBaseUrl);
                loaded = true;
            } catch (Exception e) {
                // Sin Keystore usable no se guarda nada: el nativo sigue sin sesión, como antes.
            }
        }
    }

    public static void clear(Context context) {
        synchronized (LOCK) {
            prefs(context).edit().remove(KEY_BLOB).apply();
            cached = null;
            loaded = true;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
        if (entry instanceof KeyStore.SecretKeyEntry) {
            return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
        }
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return generator.generateKey();
    }

    /** Para las respuestas a la página: todo menos el token. */
    static JSONObject publicInfo(Session session) throws JSONException {
        JSONObject json = new JSONObject();
        json.put("hasSession", true);
        json.put("userId", session.userId);
        json.put("email", session.email);
        json.put("username", session.username);
        json.put("apiBaseUrl", session.apiBaseUrl);
        return json;
    }
}
