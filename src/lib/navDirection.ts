/**
 * Dirección del cambio de pantalla, en <html data-nav-dir> durante un momento: "back" al tocar una pestaña de la barra
 * que está a la izquierda de la actual, "forward" si no. La entrada de la pantalla nueva no lo usa (ver
 * `pageEnterAnimation`): las pestañas cambian al instante y las vueltas del historial se detectan con `takePopNavigation`.
 */
let timer: ReturnType<typeof setTimeout> | undefined;

/**
 * Para una pantalla que ya se anima sola al abrirse o cerrarse (la bandeja de mensajes, el gesto de volver): evita
 * que la entrada de PageTransition se sume encima y la pantalla "salte".
 * Usa la clase `root-swipe-back` en <html>, la misma que pone el gesto de volver (SwipeBack).
 */
export function skipPageTransition(ms = 1000) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("root-swipe-back");
  setTimeout(() => root.classList.remove("root-swipe-back"), ms);
}

export function setNavDirection(direction: "forward" | "back") {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.navDir = direction;
  clearTimeout(timer);
  timer = setTimeout(() => {
    delete document.documentElement.dataset.navDir;
  }, 900);
}

/**
 * Las pestañas no usan la entrada desde el costado de PageTransition: en el teléfono las dos pantallas ya se deslizaron
 * juntas antes de cambiar la ruta (useTabPager) y en escritorio el cambio es instantáneo. La entrada queda para abrir y volver de una pantalla (evento, perfil, chat). PageTransition lo lee al confirmarse la navegación y lo borra.
 */
let tabSwitchUntil = 0;

export function markTabSwitch(now = Date.now()) {
  tabSwitchUntil = now + 5000;
}

export function isTabSwitchPending(now = Date.now()) {
  return now < tabSwitchUntil;
}

export function clearTabSwitch() {
  tabSwitchUntil = 0;
}

/**
 * Vuelta del historial (botón atrás del sistema, router.back, el gesto de volver). En un popstate, React suele confirmar
 * la pantalla nueva dentro del mismo evento, desde el listener del router de Next, antes de que corran los listeners que
 * se registraron después: por eso PageTransition también mira si el evento en curso es el popstate. Si la pantalla se
 * confirma más tarde (había que pedirla al servidor), alcanza con este listener, que anota adónde se volvió.
 */
let poppedTo: string | null = null;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => notePopNavigation(window.location.pathname), { capture: true });
}

export function notePopNavigation(pathname: string) {
  poppedTo = pathname;
}

function samePath(a: string, b: string) {
  try {
    return decodeURI(a) === decodeURI(b);
  } catch {
    return a === b;
  }
}

/**
 * ¿La pantalla que se está confirmando (`pathname`) vino del historial? `currentEventType` es el tipo de `window.event`
 * en ese momento. Se lee una vez por cambio de pantalla.
 */
export function takePopNavigation(pathname: string, currentEventType?: string): boolean {
  const pop = currentEventType === "popstate" || (poppedTo !== null && samePath(poppedTo, pathname));
  poppedTo = null;
  return pop;
}

export interface PageEnterInput {
  /** Toque en la barra de pestañas o gesto entre pestañas (`markTabSwitch`): cambio instantáneo. */
  tabSwitch: boolean;
  /** Vuelta del historial (`takePopNavigation`): la pantalla entra desde la izquierda. */
  back: boolean;
  /** La pantalla ya se anima sola (`skipPageTransition`, gesto de volver). */
  skipped: boolean;
  reducedMotion: boolean;
  /** Pantalla de escritorio (768 px o más). */
  wide: boolean;
}

export interface PageEnterAnimation {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
}

/**
 * Cómo entra la pantalla nueva al cambiar de pantalla, o `null` si no se anima. Se mueve solo la pantalla nueva, con
 * `translate` y `opacity`, que el navegador anima sin volver a pintar; la anterior ya se ocultó. Antes era un View
 * Transition, que saca una foto de la pantalla que se va y de la que llega antes de moverse: en iPhone (WebKit),
 * saliendo de la home de eventos, la app quedaba congelada entre 0,5 y 2 s al tocar un evento (dic 2026).
 * En el teléfono, al abrir una pantalla (evento, perfil, chat) la nueva entra desde la derecha y al volver desde la
 * izquierda; en escritorio, un fundido corto.
 */
export function pageEnterAnimation(input: PageEnterInput): PageEnterAnimation | null {
  if (input.tabSwitch || input.skipped || input.reducedMotion) return null;
  if (input.wide) {
    return {
      keyframes: [
        { opacity: 0, translate: "0 6px" },
        { opacity: 1, translate: "0 0" },
      ],
      options: { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    };
  }
  return {
    keyframes: [
      { translate: input.back ? "-28% 0" : "28% 0", opacity: 0.6 },
      { translate: "0 0", opacity: 1 },
    ],
    options: { duration: 340, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
  };
}
