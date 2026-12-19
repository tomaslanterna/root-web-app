import { Capacitor } from "@capacitor/core";

/**
 * Abre una página de afuera (por ejemplo el checkout de Mercado Pago, que no deja pagar dentro de un WebView).
 * - App nativa: navegador dentro de la app (`@capacitor/browser`: SFSafariViewController en iOS, Custom Tabs en
 *   Android). En builds viejos sin el plugin, navega la WebView: `allowNavigation` (capacitor.config.ts) manda los
 *   dominios ajenos al navegador del sistema.
 * - Web: la misma pestaña (una pestaña nueva después de un pedido a la API la bloquea el navegador). La vuelta llega
 *   por las `back_urls` que arma el backend.
 * Solo acepta https.
 */
export async function openExternalUrl(url: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("URL inválida");
  }
  if (parsed.protocol !== "https:") throw new Error("Solo se abren páginas https");

  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Browser")) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url: parsed.toString() });
    return;
  }
  window.location.assign(parsed.toString());
}

/**
 * Abre un archivo (URL firmada: la entrada, la evidencia de un reclamo). En la web va en otra pestaña, así no se sale
 * de la pantalla (se llama directo desde el toque, sin esperar un pedido, para que el navegador no la bloquee); en la
 * app, en el navegador de adentro.
 */
export function openFileUrl(url: string): void {
  if (Capacitor.isNativePlatform()) {
    void openExternalUrl(url).catch(() => undefined);
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.protocol !== "https:") return;
  window.open(parsed.toString(), "_blank", "noopener,noreferrer");
}

/**
 * Avisa cuando se cierra el navegador de adentro de la app (`browserFinished`: la persona tocó "Listo" o volvió).
 * Al cerrarlo la página no pasa a segundo plano, así que `visibilitychange` no se entera. En la web no hace nada.
 */
export function onExternalBrowserClosed(callback: () => void): () => void {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("Browser")) return () => undefined;
  let disposed = false;
  let remove: (() => Promise<void>) | undefined;
  void import("@capacitor/browser")
    .then(({ Browser }) => Browser.addListener("browserFinished", callback))
    .then((handle) => {
      if (disposed) void handle.remove();
      else remove = () => handle.remove();
    })
    .catch(() => undefined);
  return () => {
    disposed = true;
    void remove?.();
  };
}

/** Cierra el navegador de adentro si quedó abierto (por ejemplo al volver a la app con un link `root://`). En
 * Android no se puede cerrar desde la app: no hace nada. */
export async function closeExternalBrowser(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios" || !Capacitor.isPluginAvailable("Browser")) return;
  try {
    const { Browser } = await import("@capacitor/browser");
    await Browser.close();
  } catch {
    // No había ninguno abierto.
  }
}
