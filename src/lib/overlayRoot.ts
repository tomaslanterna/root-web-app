/**
 * Contenedor del tema donde se montan los diálogos. Al entrar directo a una crew, un evento o una comunidad (link o
 * notificación), React deja en el HTML la copia del servidor dentro de un `<div hidden id="S:1">`, antes que la de
 * verdad: tomar el primer `[data-theme]` montaba el diálogo ahí y no se veía.
 */
export function pickOverlayRoot<T extends Pick<Element, "closest">>(themes: Iterable<T>): T | null {
  for (const theme of themes) {
    if (!theme.closest("[hidden]")) return theme;
  }
  return null;
}
