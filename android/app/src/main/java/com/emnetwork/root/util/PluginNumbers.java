package com.emnetwork.root.util;

import androidx.annotation.Nullable;
import com.getcapacitor.PluginCall;

/**
 * Números que manda la página a un plugin. {@link PluginCall#getDouble} de Capacitor solo acepta Double, Float e
 * Integer: una hora en ms (por ejemplo 1765756800000) llega como Long desde org.json y devolvía null. Por eso
 * {@code armEvent} rechazaba siempre y la notificación de Android ignoraba la llegada y el fin de la fiesta.
 */
public final class PluginNumbers {
    private PluginNumbers() {}

    /** Cualquier número (Integer, Long, Double…) como double; null si falta o no es un número finito. */
    @Nullable
    public static Double number(PluginCall call, String name) {
        return toDouble(call.getData().opt(name));
    }

    /** Una hora en ms epoch (o cualquier entero) como long; null si falta o no es un número finito. */
    @Nullable
    public static Long epochMs(PluginCall call, String name) {
        Double value = number(call, name);
        return value == null ? null : Math.round(value);
    }

    @Nullable
    static Double toDouble(@Nullable Object value) {
        if (!(value instanceof Number)) return null;
        double d = ((Number) value).doubleValue();
        return Double.isNaN(d) || Double.isInfinite(d) ? null : d;
    }
}
