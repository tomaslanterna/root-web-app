/**
 * Loader de la boca de root, al estilo del pull to refresh de Amazon (dic 2026, Mathi): mientras se tira se dibuja una
 * raya tenue de izquierda a derecha; al soltar, la raya se llena de lima fuerte de derecha a izquierda, se dobla en la
 * boca del isotipo (con la pera, que se dibuja desde el centro) y se queda quieta hasta que termina de cargar. Sin
 * golpes ni rebote: cada punto va de la raya a la boca sin pasarse. Al terminar, `PullToRefresh` la achica y la
 * desvanece mientras el contenido sube (`MOUTH_EXIT_MS`).
 *
 * Lógica pura (sin React ni DOM) para poder probarla: `RootMouthLoader` la dibuja. Tests en `rootMouth.test.mjs`.
 */

/** viewBox del SVG: `0 0 370 240`. */
export const MOUTH_VIEWBOX = "0 0 370 240";
export const LIP_STROKE = 26;

// Puntos de control (x) de los tres tramos cúbicos de la boca, sacados del isotipo.
const X = [17, 50, 110, 190, 228, 252, 277, 312, 336, 352];
const MOUTH = [167, 130, 108, 108, 108, 116, 114, 111, 68, 36];
// La raya recta usa las mismas x a esta altura.
const LINE_Y = 112;
// Pera (labio de abajo), un tramo cúbico.
const LIP = "M90,207 C115,216 155,218 188,202";

/** Opacidad de la raya tenue que se dibuja mientras se tira. */
export const DIM_OPACITY = 0.38;

// Tiempos desde que se suelta (s), sacados del video de Amazon.
/** La raya tenue queda un instante antes de llenarse. */
const FILL_START_S = 0.08;
/** El lima fuerte la recorre de derecha a izquierda. */
const FILL_END_S = 0.48;
/** Después se dobla en la boca, rápido y sin pasarse. */
const BEND_START_S = 0.5;
const BEND_END_S = 0.72;
/** La pera se dibuja desde el centro mientras se termina de doblar. */
const LIP_START_S = 0.58;
const LIP_END_S = 0.8;
/** Cuánto se ve la boca armada y quieta antes de irse, aunque la recarga sea instantánea (s). */
const HOLD_S = 0.4;

/** Tiempo mínimo que se muestra al soltar: llenado, doblez, pera y un momento quieta (ms). */
export const MOUTH_MIN_MS = Math.round((LIP_END_S + HOLD_S) * 1000);
/** Lo que tarda en achicarse y desvanecerse al terminar (ms). */
export const MOUTH_EXIT_MS = 220;
/** Hasta dónde se achica al irse. */
export const MOUTH_EXIT_SCALE = 0.4;

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const n = (v: number) => Number(v.toFixed(1));
const r3 = (v: number) => Number(v.toFixed(3));

/** Puntos de la boca: `bend` 0 = raya recta, 1 = boca del isotipo. */
export function mouthPoints(bend: number): Array<[number, number]> {
  const b = clamp(bend);
  return X.map((x, i) => [x, n(LINE_Y + (MOUTH[i] - LINE_Y) * b)]);
}

export function mouthPath(bend: number) {
  const p = mouthPoints(bend).map(([x, y]) => `${x},${y}`);
  return `M${p[0]} C${p[1]} ${p[2]} ${p[3]} C${p[4]} ${p[5]} ${p[6]} C${p[7]} ${p[8]} ${p[9]}`;
}

export interface MouthFrame {
  mainD: string;
  stroke: number;
  /** stroke-dashoffset de la raya tenue con pathLength=1: 1 vacía, 0 completa (se dibuja de izquierda a derecha). */
  dimOffset: number;
  dimOpacity: number;
  /** stroke-dasharray de la raya fuerte con pathLength=1: el tramo lleno. */
  fillDash: string;
  /** stroke-dashoffset de la raya fuerte: corre el tramo al final, así se llena de derecha a izquierda. */
  fillOffset: number;
  /** 0 mientras no hay tramo fuerte: un trazo de largo 0 con punta redonda igual pinta un punto. */
  fillOpacity: number;
  lipD: string;
  /** stroke-dasharray de la pera con pathLength=1: se dibuja desde el centro hacia los costados (con `lipOffset`). */
  lipDash: string;
  /** stroke-dashoffset de la pera: centra el tramo dibujado (un dash vacío al principio pintaría un punto). */
  lipOffset: number;
  /** 0 mientras la pera no empezó a dibujarse (un trazo de largo 0 con punta redonda pinta dos puntitos). */
  lipOpacity: number;
}

function frame(bend: number, dim: number, fill: number, lip: number, dimOpacity: number): MouthFrame {
  return {
    mainD: mouthPath(bend),
    stroke: n(26 + 28 * bend),
    dimOffset: r3(1 - dim),
    dimOpacity: r3(dimOpacity),
    fillDash: `${r3(fill)} 2`,
    fillOffset: r3(-(1 - fill)),
    fillOpacity: fill > 0 ? 1 : 0,
    lipD: LIP,
    lipDash: `${r3(lip)} 1`,
    lipOffset: r3(-(1 - lip) / 2),
    lipOpacity: lip > 0 ? 1 : 0,
  };
}

/** Mientras se tira: la raya tenue se dibuja según cuánto se tiró (0 a 1). */
export function pullFrame(progress: number): MouthFrame {
  return frame(0, clamp(progress), 0, 0, DIM_OPACITY);
}

/** Después de soltar, a `t` segundos: se llena de derecha a izquierda, se dobla en la boca y queda quieta. */
export function refreshFrame(t: number): MouthFrame {
  const fill = easeInOut(seg(t, FILL_START_S, FILL_END_S));
  const bend = easeInOut(seg(t, BEND_START_S, BEND_END_S));
  const lip = easeInOut(seg(t, LIP_START_S, LIP_END_S));
  // Ya lleno, la tenue queda tapada; se apaga para que no asome por los bordes al doblarse.
  return frame(bend, 1, fill, lip, fill >= 1 ? 0 : DIM_OPACITY);
}

/** Cuadro quieto para `prefers-reduced-motion`: la boca armada. */
export function stillFrame(): MouthFrame {
  return refreshFrame(LIP_END_S);
}

/** true cuando ya terminó de armarse: desde ahí el cuadro no cambia y no hace falta seguir animando. */
export function isMouthFormed(t: number) {
  return t >= LIP_END_S;
}
