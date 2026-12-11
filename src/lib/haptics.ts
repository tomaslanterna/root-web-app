/**
 * Vibración corta donde el navegador la expone (Android / Chrome). En iOS el WebView no tiene navigator.vibrate:
 * para el "tic" de selección nativo hace falta @capacitor/haptics (no instalado). Nunca falla.
 */
export function haptic(kind: "selection" | "light" = "selection") {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "selection" ? 6 : 14);
    }
  } catch {
    // sin vibración
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}
