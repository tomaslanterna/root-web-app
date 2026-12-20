/** Aviso chiquito abajo de la pantalla ("Link copiado"). Lo muestra `<ToastHost />` del layout. */
export const TOAST_EVENT = "root:toast";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastDetail {
  message: string;
  /** Botón al lado del texto ("Deshacer"). Con botón el aviso dura más. */
  action?: ToastAction;
}

export function showToast(message: string, options?: { action?: ToastAction }) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail: { message, action: options?.action } }));
}
