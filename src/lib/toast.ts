/** Aviso chiquito abajo de la pantalla ("Link copiado"). Lo muestra `<ToastHost />` del layout. */
export const TOAST_EVENT = "root:toast";

export function showToast(message: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<string>(TOAST_EVENT, { detail: message }));
}
