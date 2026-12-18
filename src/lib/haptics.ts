import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

/**
 * Toque háptico corto. En la app nativa usa @capacitor/haptics (el "tic" de selección de iOS y la vibración de
 * Android); en el navegador, navigator.vibrate donde exista (Android / Chrome; Safari no vibra). Nunca falla: en builds
 * viejos de la app, sin el plugin, cae a navigator.vibrate o no hace nada.
 */
export function haptic(kind: "selection" | "light" | "medium" | "success" = "selection") {
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Haptics")) {
    const done =
      kind === "selection"
        ? Haptics.selectionChanged()
        : kind === "success"
          ? Haptics.notification({ type: NotificationType.Success })
          : Haptics.impact({ style: kind === "medium" ? ImpactStyle.Medium : ImpactStyle.Light });
    void done.catch(() => undefined);
    return;
  }
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "selection" ? 6 : kind === "light" ? 14 : kind === "medium" ? 24 : [20, 60, 32]);
    }
  } catch {
    // sin vibración
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
