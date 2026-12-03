/**
 * Lógica de "compartir" separada de Capacitor y del navegador para poder probarla.
 * Ver `src/lib/share.ts`, que la conecta con el menú nativo y el portapapeles.
 */

export interface ShareData {
  title: string;
  text?: string;
  url: string;
}

/** Qué pasó al tocar compartir. */
export type ShareOutcome = "shared" | "cancelled" | "copied" | "failed" | "busy";

export interface ShareDeps {
  /** Menú nativo de la app (iOS/Android). `undefined` en la web. */
  nativeShare?: (data: ShareData) => Promise<void>;
  /** `navigator.share` del navegador, si existe. */
  webShare?: (data: ShareData) => Promise<void>;
  copy: (text: string) => Promise<boolean>;
  notify: (message: string) => void;
}

export const LINK_COPIED_MESSAGE = "Link copiado";
export const LINK_COPY_FAILED_MESSAGE = "No pudimos copiar el link";

/** El usuario cerró el menú sin elegir nada: no hay que hacer nada más. */
export function isShareCancel(error: unknown): boolean {
  const e = error as { name?: string; message?: string; code?: string } | null;
  if (!e) return false;
  if (e.name === "AbortError") return true;
  // @capacitor/share rechaza con "Share canceled" en iOS y Android.
  return /cancel/i.test(`${e.message ?? ""} ${e.code ?? ""}`);
}

/** Ya hay un menú de compartir abierto (por ejemplo, un segundo toque mientras se cierra el anterior). */
function isShareBusy(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === "InvalidStateError";
}

/**
 * Abre el menú de compartir del celular. Solo si no hay ninguno disponible
 * (o el sistema lo rechaza) se copia el link y se avisa con "Link copiado".
 * Cerrar el menú no copia nada, igual que en Instagram o X.
 */
export async function runShare(data: ShareData, deps: ShareDeps): Promise<ShareOutcome> {
  const share = deps.nativeShare ?? deps.webShare;
  if (share) {
    try {
      await share(data);
      return "shared";
    } catch (error) {
      if (isShareCancel(error)) return "cancelled";
      if (isShareBusy(error)) return "busy";
      // Otro error (sin permiso del sistema, datos no soportados): se copia el link.
    }
  }
  if (await deps.copy(data.url)) {
    deps.notify(LINK_COPIED_MESSAGE);
    return "copied";
  }
  deps.notify(LINK_COPY_FAILED_MESSAGE);
  return "failed";
}
