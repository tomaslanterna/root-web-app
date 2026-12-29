/**
 * Volver al tope de la pantalla, como al tocar la pestaña actual en Instagram o en iOS.
 *
 * La mayoría de las pantallas scrollean la ventana. Algunas (detalle de comunidad, chats) scrollean una caja propia:
 * si la ventana ya está arriba, se sube la caja visible con scroll de la pantalla actual.
 */
export function scrollScreenToTop(root: ParentNode = document, win: Window = window): boolean {
  const reduce = win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = reduce ? "auto" : "smooth";
  if (win.scrollY > 0) {
    win.scrollTo({ top: 0, behavior });
    return true;
  }
  const box = scrolledBox(root);
  if (!box) return false;
  box.scrollTo({ top: 0, behavior });
  return true;
}

/** La primera caja visible de la pantalla actual que está scrolleada hacia abajo. */
export function scrolledBox(root: ParentNode): HTMLElement | null {
  const page = root.querySelector<HTMLElement>("[data-page-root]:not([hidden] *)") ?? root;
  for (const el of Array.from(page.querySelectorAll<HTMLElement>("*"))) {
    if (el.scrollTop <= 0) continue;
    // Las pantallas que cacheComponents deja ocultas siguen en el DOM: solo cuenta lo que se ve.
    if (typeof el.checkVisibility === "function" ? !el.checkVisibility() : el.getClientRects().length === 0) continue;
    return el;
  }
  return null;
}
