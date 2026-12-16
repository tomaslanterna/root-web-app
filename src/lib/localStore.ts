/**
 * Lectura de `localStorage` para `useSyncExternalStore`: avisa a los suscriptores cuando esta pestaña escribe (y a
 * las demás con el evento `storage`). Sin almacenamiento (modo privado viejo, sin window) devuelve null.
 */
const listeners = new Set<() => void>();

export function readLocal(key: string): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // sin almacenamiento: vale solo mientras la pantalla está abierta
  }
  listeners.forEach((listener) => listener());
}

export function subscribeLocal(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}
