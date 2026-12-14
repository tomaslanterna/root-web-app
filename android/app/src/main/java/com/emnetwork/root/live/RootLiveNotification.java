package com.emnetwork.root.live;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.drawable.IconCompat;
import com.emnetwork.root.MainActivity;
import com.emnetwork.root.R;
import java.text.NumberFormat;
import java.util.Locale;

/**
 * Notificación en curso que hace de "Live Activity" en Android: se ve en la pantalla de bloqueo y
 * en el panel, con el mismo diseño que la de iOS (flyer, nombre, cuenta regresiva o pasos).
 * La cuenta regresiva corre sola con un Chronometer: no hay que actualizarla cada segundo.
 */
final class RootLiveNotification {
    static final String CHANNEL_ID = "root_live_event";
    static final int NOTIFICATION_ID = 7421;

    private RootLiveNotification() {}

    static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.root_live_channel_name),
            // LOW: se actualiza seguido (pasos) y nunca debe sonar ni vibrar.
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription(context.getString(R.string.root_live_channel_description));
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    /** Fuera del servicio (cuenta regresiva o si el sistema no dejó iniciarlo): fondo del sistema, con tarjeta. */
    static Notification build(Context context, RootLiveEventState state, Bitmap thumbnail) {
        return build(context, state, thumbnail, false);
    }

    /**
     * @param foreground true si es la notificación del servicio en primer plano. Ahí Android pinta toda la notificación
     *     de oscuro (setColorized), así que el contenido va sin tarjeta propia y usa todo el ancho.
     */
    static Notification build(Context context, RootLiveEventState state, Bitmap thumbnail, boolean foreground) {
        Intent intent = new Intent(context, MainActivity.class)
            .setAction(Intent.ACTION_VIEW)
            .setData(Uri.parse("root://events/" + Uri.encode(state.eventId)))
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(
            context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        return new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(smallIcon(context))
            // Fondo oscuro en toda la notificación, como la Live Activity de iOS. Android solo lo aplica mientras es
            // la notificación del servicio en primer plano (bailando); si no, este color queda como acento del ícono.
            .setColor(CARD_BG)
            .setColorized(true)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(views(context, R.layout.root_live_collapsed, state, thumbnail, foreground))
            .setCustomBigContentView(views(context, R.layout.root_live_expanded, state, thumbnail, foreground))
            .setContentTitle(state.title)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_EVENT)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .build();
    }

    private static final int CARD_BG = 0xFF141416;
    private static final int LIME = 0xFFD4FF00;
    private static final int LIVE_RED = 0xFFFF5A36;
    private static final int SUBTITLE_GRAY = 0xFF8E8E93;

    /**
     * Mismos tres estados que la Live Activity de iOS (RootLiveActivityWidget.swift):
     * - dancing: punto rojo + "EN VIVO", nombre; a la derecha los pasos (lima, itálica) con "PASOS" y flecha lima.
     * - started_away: solo el nombre; a la derecha "¡NO TE LO PIERDAS!" en rojo y flecha roja.
     * - antes de ir: reloj lima + hora, nombre; a la derecha la cuenta regresiva (o "HOY") con "COMIENZA EN" y flecha gris.
     */
    private static RemoteViews views(
        Context context, int layout, RootLiveEventState state, Bitmap thumbnail, boolean foreground
    ) {
        RemoteViews v = new RemoteViews(context.getPackageName(), layout);
        if (foreground) {
            // La notificación ya es oscura entera: sin tarjeta con borde adentro, así se ve como una sola franja.
            v.setInt(R.id.root_live_root, "setBackgroundResource", 0);
            int vertical = dp(context, 4);
            v.setViewPadding(R.id.root_live_root, 0, vertical, dp(context, 4), vertical);
        }
        v.setTextViewText(R.id.root_live_title, state.title.toUpperCase(Locale.ROOT));

        // Flyer del evento; sin flyer, destellos lima sobre el fondo obsidiana (como en iOS).
        if (thumbnail != null) {
            v.setImageViewBitmap(R.id.root_live_image, thumbnail);
            v.setViewVisibility(R.id.root_live_image, View.VISIBLE);
            v.setViewVisibility(R.id.root_live_placeholder, View.GONE);
        } else {
            v.setViewVisibility(R.id.root_live_image, View.GONE);
            v.setViewVisibility(R.id.root_live_placeholder, View.VISIBLE);
        }

        boolean dancing = RootLiveEventState.MODE_DANCING.equals(state.mode);
        boolean away = RootLiveEventState.MODE_STARTED_AWAY.equals(state.mode);
        boolean upcoming = !dancing && !away;
        boolean countingDown = upcoming && state.eventStartEpochMs > System.currentTimeMillis();

        v.setViewVisibility(R.id.root_live_status_row, away ? View.GONE : View.VISIBLE);
        if (dancing) {
            v.setImageViewResource(R.id.root_live_status_icon, R.drawable.root_live_dot);
            v.setTextViewText(R.id.root_live_status, context.getString(R.string.root_live_now));
            v.setTextColor(R.id.root_live_status, LIVE_RED);
        } else if (upcoming) {
            v.setImageViewResource(R.id.root_live_status_icon, R.drawable.root_live_clock);
            v.setTextViewText(R.id.root_live_status, state.startHourLabel);
            v.setTextColor(R.id.root_live_status, 0xFFFFFFFF);
        }

        v.setViewVisibility(R.id.root_live_countdown, countingDown ? View.VISIBLE : View.GONE);
        if (countingDown) {
            long base = SystemClock.elapsedRealtime() + (state.eventStartEpochMs - System.currentTimeMillis());
            v.setChronometerCountDown(R.id.root_live_countdown, true);
            v.setChronometer(R.id.root_live_countdown, base, null, true);
        }
        v.setViewVisibility(R.id.root_live_today, upcoming && !countingDown ? View.VISIBLE : View.GONE);

        v.setViewVisibility(R.id.root_live_steps, dancing ? View.VISIBLE : View.GONE);
        if (dancing) {
            NumberFormat format = NumberFormat.getIntegerInstance(new Locale("es", "UY"));
            v.setTextViewText(R.id.root_live_steps, format.format(state.steps));
        }

        v.setViewVisibility(R.id.root_live_away, away ? View.VISIBLE : View.GONE);

        v.setViewVisibility(R.id.root_live_label, away ? View.GONE : View.VISIBLE);
        v.setTextViewText(
            R.id.root_live_label,
            context.getString(dancing ? R.string.root_live_steps_label : R.string.root_live_starts_in)
        );

        // Flecha: lima al 85% bailando, roja al 80% si arrancó y no estás, gris antes de ir.
        int chevron = dancing ? withAlpha(LIME, 0.85f) : away ? withAlpha(LIVE_RED, 0.8f) : SUBTITLE_GRAY;
        v.setInt(R.id.root_live_chevron, "setColorFilter", chevron);
        return v;
    }

    private static int dp(Context context, int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    private static int withAlpha(int color, float alpha) {
        return (Math.round(alpha * 255) << 24) | (color & 0x00FFFFFF);
    }

    private static IconCompat smallIcon(Context context) {
        Drawable glyph = ContextCompat.getDrawable(context, R.drawable.ic_stat_root);
        int size = Math.max(24, Math.round(24 * context.getResources().getDisplayMetrics().density));
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        glyph.setBounds(0, 0, size, size);
        glyph.draw(new Canvas(bitmap));
        return IconCompat.createWithBitmap(bitmap);
    }
}
