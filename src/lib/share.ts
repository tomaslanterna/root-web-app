import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { copyTextToClipboard } from "@/lib/utils";
import { showToast } from "@/lib/toast";
import { runShare, type ShareData, type ShareOutcome } from "@/lib/shareCore";

export type { ShareData, ShareOutcome } from "@/lib/shareCore";

let inFlight = false;

/**
 * Comparte un link con el menú del sistema: en la app nativa el de iOS/Android
 * (`@capacitor/share`), en el navegador `navigator.share`. Si no hay menú, copia
 * el link y muestra el aviso "Link copiado". Los toques mientras el menú está
 * abierto se ignoran.
 */
export async function shareLink(data: ShareData): Promise<ShareOutcome> {
  if (typeof window === "undefined") return "failed";
  if (inFlight) return "busy";
  inFlight = true;
  try {
    const native = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Share");
    return await runShare(data, {
      nativeShare: native
        ? async ({ title, text, url }) => {
            await Share.share({ title, text, url, dialogTitle: title });
          }
        : undefined,
      webShare:
        typeof navigator !== "undefined" && typeof navigator.share === "function"
          ? (payload) => navigator.share(payload)
          : undefined,
      copy: copyTextToClipboard,
      notify: showToast,
    });
  } finally {
    inFlight = false;
  }
}

/** Link absoluto a una ruta de la app (sin `?from=...` ni otros parámetros de navegación). */
export function appUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${window.location.origin}${clean}`;
}
