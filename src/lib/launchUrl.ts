/**
 * El link que abrió la app puede llegar dos veces: por el evento `appUrlOpen` y por `getLaunchUrl`, que además lo
 * devuelve para siempre (iOS y Android lo guardan hasta cerrar la app). Como la página a veces se recarga entera, sin
 * esto cada recarga volvía a llevar a ese link. Lo último abierto vive en sessionStorage: se borra al cerrar la app.
 */
const KEY = "root.launchUrl";
/** Las dos entregas de un mismo toque llegan casi juntas. */
const SAME_TAP_MS = 4000;

type Store = Pick<Storage, "getItem" | "setItem">;

/** true si hay que ir a ese link. `launch`: vino de getLaunchUrl; `event`: de appUrlOpen (siempre es un toque nuevo). */
export function shouldOpenUrl(url: string, source: "launch" | "event", store: Store, now = Date.now()): boolean {
  try {
    const last = JSON.parse(store.getItem(KEY) ?? "null") as { url?: string; at?: number } | null;
    if (last?.url === url && (source === "launch" || now - (last.at ?? 0) < SAME_TAP_MS)) return false;
    store.setItem(KEY, JSON.stringify({ url, at: now }));
  } catch {
    // Sin almacenamiento: se abre igual.
  }
  return true;
}
