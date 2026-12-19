// Hoja "Descargá la app" para quien entra a la web por el QR de una campaña (`?utm_source=qr`).
// Lógica pura: la usan `useAppDownloadPrompt` y `AppDownloadPrompt`. Tests en appDownload.test.mjs.

export type StorePlatform = "ios" | "android";

/** Apple ID de root en App Store (publicada en UY, AR y BR; no en EE. UU.). */
export const APP_STORE_ID = "6830722698";
/**
 * Con país: sin él, la web de Apple manda a la tienda de EE. UU., donde la app no está, y da 404 (pasa si el link se
 * abre en un navegador dentro de otra app). En el iPhone la App Store abre la app en la tienda de la cuenta de cada
 * uno, así que /uy/ también sirve para Argentina. `l=es-MX` muestra la página web de Apple en español.
 */
export const APP_STORE_URL = `https://apps.apple.com/uy/app/root/id${APP_STORE_ID}?l=es-MX`;
/** Mismo paquete que `APP_ID` de src/lib/appLinks.ts. */
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.emnetwork.root";

/**
 * Dónde sale la hoja. Por ahora solo iOS: la app todavía no está en Google Play. Para sumar Android, agregar
 * "android" acá (el link de Play ya está armado en `storeUrl`).
 */
export const SHEET_PLATFORMS: readonly StorePlatform[] = ["ios"];

export function showsAppSheet(platform: StorePlatform | null): platform is StorePlatform {
  return platform !== null && SHEET_PLATFORMS.includes(platform);
}

/** La hoja sale solo con este valor en `utm_source`. */
export const QR_SOURCE = "qr";
/** Sin `utm_campaign` (o con uno inválido) la campaña se llama así. */
export const DEFAULT_CAMPAIGN = "qr";

/** Pendiente de mostrar en esta pestaña: el parámetro ya se sacó de la URL. */
export const PENDING_KEY = "root.appDownload.pending";
/** Campañas que ya se mostraron en este teléfono. */
export const SEEN_KEY = "root.appDownload.seen";
const MAX_SEEN = 20;

const UTM_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

/**
 * iPhone/iPad o Android según el user agent. El iPad con iPadOS 13+ se presenta como Mac: se reconoce porque tiene
 * pantalla táctil (`maxTouchPoints`), cosa que una Mac no tiene. Escritorio y lo demás: null (no se muestra).
 */
export function storePlatform(userAgent: string, maxTouchPoints = 0): StorePlatform | null {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent)) return "ios";
  if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "ios";
  return null;
}

/** La campaña si la URL viene del QR (`utm_source=qr`); si no, null. */
export function readQrCampaign(search: string): string | null {
  const params = new URLSearchParams(search);
  if (params.get("utm_source")?.trim().toLowerCase() !== QR_SOURCE) return null;
  const campaign = params.get("utm_campaign")?.trim().toLowerCase() ?? "";
  return /^[a-z0-9][a-z0-9_-]{0,59}$/.test(campaign) ? campaign : DEFAULT_CAMPAIGN;
}

/** El query sin los `utm_*`, con "?" si queda algo y vacío si no. Los otros parámetros (`rp`, filtros) quedan. */
export function withoutUtm(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of UTM_PARAMS) params.delete(key);
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

export interface PendingAppDownload {
  campaign: string;
  platform: StorePlatform;
}

/** Lo pendiente guardado en sessionStorage; null si no hay o no es válido. */
export function parsePending(raw: string | null): PendingAppDownload | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof PendingAppDownload, unknown>> | null;
    const platform = value?.platform;
    const campaign = value?.campaign;
    if ((platform !== "ios" && platform !== "android") || typeof campaign !== "string" || !campaign) return null;
    return { campaign, platform };
  } catch {
    return null;
  }
}

export function parseSeen(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Suma la campaña a las vistas (las últimas MAX_SEEN). */
export function markSeen(seen: string[], campaign: string): string[] {
  return [...seen.filter((item) => item !== campaign), campaign].slice(-MAX_SEEN);
}

/** Link a la tienda. En Play la campaña viaja como `referrer`, así Play Console cuenta las instalaciones por QR. */
export function storeUrl(platform: StorePlatform, campaign: string): string {
  if (platform === "ios") return APP_STORE_URL;
  const referrer = new URLSearchParams({ utm_source: QR_SOURCE, utm_medium: "print", utm_campaign: campaign }).toString();
  return `${PLAY_STORE_URL}&referrer=${encodeURIComponent(referrer)}`;
}
