/**
 * Paso de una pestaña a otra como en Instagram (Mathi, 23/12): las dos pantallas viajan juntas, una al lado de la otra,
 * siguiendo el dedo, con un hueco negro en el medio y las esquinas redondeadas del teléfono. Acá están las cuentas y el
 * aviso a la barra de abajo; el DOM lo mueve `useTabPager`.
 */

/** Hueco entre las dos pantallas (pt), medido en el video de Instagram en un iPhone. */
export const PAGE_GAP = 12;

export interface PageOffsets {
  /** Corrimiento horizontal de la pantalla que se va y de la que llega (pt). */
  from: number;
  to: number;
  /** 0 = la de antes, 1 = la nueva. */
  progress: number;
}

/**
 * Dónde va cada pantalla cuando el dedo recorrió `drag` pt hacia la pestaña nueva. `step` es 1 si la nueva está a la
 * derecha en la barra (entra desde la derecha) y -1 si está a la izquierda.
 */
export function pageOffsets(drag: number, width: number, step: 1 | -1): PageOffsets {
  const total = width + PAGE_GAP;
  const moved = Math.min(total, Math.max(0, drag));
  return { from: moved === 0 ? 0 : -step * moved, to: step * (total - moved), progress: moved / total };
}

/** Velocidad (pt/ms) desde la que un tirón corto alcanza para pasar de pantalla. */
const FLICK = 0.3;

/** Al soltar: ¿pasa a la otra pantalla? Un tirón decide por su dirección; sin tirón, pasar la mitad. */
export function shouldComplete(progress: number, velocity: number): boolean {
  if (velocity >= FLICK) return true;
  if (velocity <= -FLICK) return false;
  return progress > 0.5;
}

/** Cuánto tarda en terminar de acomodarse (ms): sigue a la velocidad del dedo, sin ser ni brusco ni lento. */
export function settleDuration(remaining: number, velocity: number): number {
  if (remaining <= 0) return 0;
  const speed = Math.max(Math.abs(velocity), 0.9);
  return Math.round(Math.min(360, Math.max(190, (remaining / speed) * 1.6)));
}

/** Velocidad del dedo hacia la pestaña nueva (pt/ms) con las muestras de los últimos 100 ms. */
export function dragVelocity(samples: readonly { x: number; t: number }[], now: number, step: 1 | -1): number {
  const recent = samples.filter((sample) => now - sample.t <= 100);
  if (recent.length < 2) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const elapsed = last.t - first.t;
  return elapsed > 0 ? (-step * (last.x - first.x)) / elapsed : 0;
}

/** Lo que mira la barra de abajo mientras el dedo mueve las pantallas. */
export type TabSlideEvent =
  /** `position`: lugar de la burbuja en pestañas (1,5 = entre la segunda y la tercera). */
  | { type: "move"; position: number }
  /** Se soltó: la burbuja termina en `index`; `changed` si cambia de pestaña. */
  | { type: "end"; index: number; changed: boolean };

const listeners = new Set<(event: TabSlideEvent) => void>();

export function subscribeTabSlide(listener: (event: TabSlideEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitTabSlide(event: TabSlideEvent) {
  listeners.forEach((listener) => listener(event));
}

let sliding = false;

/** `useTabPager` avisa mientras las pantallas están sueltas: el scroll de la ventana se acomoda al de la pestaña que
 * llega y eso no es alguien scrolleando (la barra de abajo no tiene que achicarse). */
export function setTabSliding(next: boolean) {
  sliding = next;
}

export const isTabSliding = () => sliding;

let slider: ((href: string, step: 1 | -1) => boolean) | null = null;

/** `useTabPager` deja acá cómo pasar a una pestaña con la animación. */
export function registerTabSlider(next: (href: string, step: 1 | -1) => boolean) {
  slider = next;
  return () => {
    if (slider === next) slider = null;
  };
}

/**
 * Pasar a una pestaña con la animación (al tocarla en la barra). Devuelve false si acá no se anima (escritorio, menos
 * movimiento o una pantalla que no es la raíz de una pestaña): ahí se navega como siempre.
 */
export function slideToTab(href: string, step: 1 | -1): boolean {
  return slider?.(href, step) ?? false;
}
