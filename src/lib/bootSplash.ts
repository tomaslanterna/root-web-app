/**
 * El splash de arranque (AppSplash) es solo para abrir la app. Cualquier carga de documento completo posterior en la
 * misma sesión (las recargas que hace Next al navegar, el 401 que manda a /login, un reintento) no lo vuelve a
 * mostrar: con 3 s de animación, cada una se veía como si la app se reiniciara.
 *
 * sessionStorage dura lo que la pestaña o el WebView: una app recién abierta empieza sin la marca y ve el splash.
 */
export const BOOTED_KEY = "root_booted";
export const BOOTED_ATTRIBUTE = "data-booted";
/** Evento de `window` cuando el splash empieza a irse: las hojas que esperan al splash (AppDownloadPrompt) salen ahí. */
export const SPLASH_GONE_EVENT = "root:splash-gone";

/**
 * Script en línea que corre antes de pintar: si esta sesión ya arrancó, marca <html> y el CSS oculta el splash
 * (`html[data-booted] [data-app-splash]` en globals.css), así no se ve ni un cuadro.
 */
export const BOOTED_INLINE_SCRIPT = `try{if(sessionStorage.getItem(${JSON.stringify(BOOTED_KEY)}))document.documentElement.setAttribute(${JSON.stringify(BOOTED_ATTRIBUTE)},"")}catch(e){}`;

/** ¿Esta carga es de una sesión que ya pasó por el splash? */
export function hasBootMark(storage: Pick<Storage, "getItem"> | undefined): boolean {
  if (!storage) return false;
  try {
    return Boolean(storage.getItem(BOOTED_KEY));
  } catch {
    // sin sessionStorage (modo privado viejo): siempre splash, como antes
    return false;
  }
}

/**
 * Marca la sesión como arrancada. Se llama cuando el splash ya se vio entero (al irse), no al montarlo: si la
 * primera carga se reemplaza enseguida por otra (una redirección, un reintento), esa segunda carga lo sigue
 * mostrando. Antes se marcaba al montar y la redirección de "/" a "/events" lo cortaba a los pocos milisegundos.
 */
export function setBootMark(storage: Pick<Storage, "setItem"> | undefined): void {
  try {
    storage?.setItem(BOOTED_KEY, "1");
  } catch {
    // sin sessionStorage: siempre splash
  }
}
