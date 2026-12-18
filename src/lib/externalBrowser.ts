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
