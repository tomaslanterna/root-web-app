/**
 * Loader de los lentes de root para el pull to refresh (dic 2026, Mathi; diseño en `loader/lentes/` de los archivos del
 * proyecto): mientras se tira, una raya lima larga como la de Amazon se pinta de izquierda a derecha; al soltar se
 * acorta y se transforma en los lentes del logo (la OO), sin rebote; un brillo los cruza de izquierda a derecha y al
 * pasar deja marcadas las dos rayitas de cada lente, y se repite hasta que termina de cargar; al irse los lentes se
 * cierran rápido en la misma raya, que se afina hasta desaparecer.
 *
 * Lógica pura (sin React ni DOM) para poder probarla: `RootLensesLoader` la dibuja. Tests en `rootLenses.test.mjs`.
 */

// Unidades del isotipo (`public/brand/root-mark.svg`): los lentes miden 564 de ancho y la raya, 800.
/** Centro vertical de los lentes, donde va la raya. */
export const LENS_CENTER_Y = 12;
const BAR_HALF = 400;
const BAR_RADIUS = 21;
/** viewBox del SVG: el ancho de la raya y el alto de los lentes, centrado en la raya. */
export const LENSES_VIEWBOX = { x: -400, y: -94, width: 800, height: 212 };

/**
 * Contorno de los lentes cortado en columnas `[x, borde de arriba, borde de abajo]`, sacado del isotipo. En el puente
 * el borde de abajo es el del puente. Así cada columna va de la raya a los lentes por separado.
 */
const COLUMNS: ReadonlyArray<readonly [number, number, number]> = [
  [-282.2,-65.5,-42.5], [-280.7,-65,-33], [-279.2,-64.8,-26.8], [-277.7,-64.9,-20.8], [-276.2,-65.2,-15.7], [-274.7,-65.5,-10.6],
  [-273.2,-65.9,-5.7], [-271.7,-66.2,-1.1], [-270.2,-66.5,3.2], [-268.7,-66.8,7.3], [-267.2,-67.1,11.1], [-265.7,-67.4,14.7],
  [-264.2,-67.7,18.2], [-258.2,-68.8,30.9], [-250.2,-70.2,45.1], [-242.2,-71.4,57.2], [-234.2,-72.6,67.6], [-226.2,-73.7,76.6],
  [-218.3,-74.7,84.4], [-210.3,-75.7,91.1], [-202.3,-76.6,96.8], [-194.3,-77.4,101.6], [-186.3,-78.1,105.5], [-178.3,-78.8,108.7],
  [-170.3,-79.3,111.1], [-162.3,-79.7,112.9], [-154.3,-80,114.1], [-146.3,-80.4,114.7], [-138.3,-80.7,114.8], [-130.3,-80.9,114.4],
  [-122.3,-80.9,113.4], [-114.3,-80.9,112], [-106.4,-80.9,110.1], [-98.4,-80.9,107.7], [-90.4,-80.8,104.8], [-82.4,-80.5,101],
  [-74.4,-80.1,96.4], [-66.4,-79.7,90.9], [-58.4,-79.1,84.6], [-50.4,-78.4,76.7], [-42.4,-77.5,67.3], [-34.4,-76.5,55],
  [-26.4,-79.4,39.2], [-18.4,-83.7,15.7], [-16.9,-84.4,9], [-16.4,-84.6,6.6], [-15.9,-84.8,3.9], [-15.4,-85,0.9],
  [-14.9,-85.2,-2.9], [-14.4,-85.4,-8.7], [-13.9,-85.5,-65.3], [-13.4,-85.7,-65.6], [-12.9,-85.9,-65.8], [-12.4,-86,-66.1],
  [-11.9,-86.2,-66.4], [-11.4,-86.3,-66.6], [-10.4,-86.6,-67.1], [-2.4,-87.7,-69.4], [5.5,-87.1,-68.5], [10,-86.2,-66.6],
  [10.5,-86,-66.4], [11,-85.9,-66.1], [11.5,-85.7,-65.9], [12,-85.6,-65.7], [12.5,-85.4,-65.4], [13,-85.3,-33.2],
  [13.5,-85.1,-17.9], [14,-84.9,-8.7], [14.5,-84.8,-4.9], [15,-84.6,-2.1], [15.5,-84.4,0.5], [21.5,-81.6,23.4],
  [29.5,-77,42.5], [37.5,-78.4,56.2], [45.5,-79.6,66.8], [53.5,-80.5,75.5], [61.5,-81.4,82.8], [69.5,-82.2,88.9],
  [77.5,-82.8,94], [85.5,-83.4,98.2], [93.5,-83.9,101.7], [101.5,-84.3,104.4], [109.5,-84.6,106.6], [117.4,-84.8,108.2],
  [125.4,-84.9,109.4], [133.4,-84.9,109.6], [141.4,-84.9,109.7], [149.4,-84.9,109.6], [157.4,-84.8,109.1], [165.4,-84.6,107.7],
  [173.4,-84.4,105.5], [181.4,-84.1,102.8], [189.4,-83.7,99.4], [197.4,-83.3,95.3], [205.4,-82.8,90.1], [213.4,-82,83.9],
  [221.4,-81.3,76.6], [229.3,-80.4,68.2], [237.3,-79.5,58.6], [245.3,-78.5,47.2], [253.3,-77.4,33.6], [261.3,-76.3,17],
  [263.3,-76,12.4], [264.8,-75.7,8.8], [266.3,-75.5,4.9], [267.8,-75.2,0.7], [269.3,-75,-3.7], [270.8,-74.7,-8.3],
  [272.3,-74.5,-13.1], [273.8,-74.3,-18.2], [275.3,-74.1,-23.9], [276.8,-74.1,-30.1], [278.3,-74.4,-36.9], [279.8,-74.9,-45.2],
  [281.3,-74.9,-56.4],
];

/** Las dos rayitas de cada lente, de izquierda a derecha, y a qué altura del brillo aparece cada una. */
export const LENS_MARKS: ReadonlyArray<{ d: string; at: number }> = [
  { at: -131, d: "M -161 30.3 C -161.6 30.5, -164.7 33.7, -168.4 38.2 C -171.9 42.3, -176 47.3, -177.7 49.3 C -199.5 75.3, -200.3 76.4, -199.2 79.3 C -198.5 81.1, -195.8 82.6, -193.9 82.2 C -191.7 81.7, -191.3 81.3, -178.8 65.9 C -176.8 63.4, -174.5 60.6, -173.6 59.5 C -172.7 58.5, -169.6 54.8, -166.7 51.3 C -163.8 47.8, -159.9 43, -158.1 40.8 C -155.3 37.5, -154.7 36.4, -154.7 35 C -154.7 31.8, -157.6 29.7, -161 30.3 Z" },
  { at: -90, d: "M -129 42 C -130.1 42.4, -135.2 48.2, -143.5 58.2 C -145.9 61.2, -150.6 66.8, -153.9 70.7 C -157.3 74.6, -160.8 78.8, -161.8 80.1 C -162.9 81.4, -164 82.8, -164.4 83.1 C -169.3 88.1, -170.4 91.8, -167.8 94.2 C -163.9 97.9, -163.9 98, -142 71.6 C -123.1 48.9, -122.7 48.4, -122.7 46.3 C -122.7 42.8, -125.8 40.7, -129 42 Z" },
  { at: 164, d: "M 139.2 25.4 C 138.1 25.5, 136.4 27.3, 131.5 33.2 C 128 37.3, 123.3 43, 121 45.8 C 99.5 71.5, 99.5 71.5, 100.9 74.4 C 101.8 76.2, 104.6 77.6, 106.6 77.1 C 108.2 76.6, 110 74.5, 131.4 48.5 C 133.8 45.6, 137.9 40.7, 140.5 37.5 C 145.6 31.4, 146 30.3, 144.6 27.5 C 144 26.5, 140.9 24.6, 140.6 25.1 C 140.6 25.1, 139.9 25.2, 139.2 25.4 Z" },
  { at: 205, d: "M 169.5 38.1 C 168.5 39, 166.2 41.6, 164.3 43.8 C 162.5 46, 157.7 51.8, 153.6 56.7 C 145.1 66.8, 135.6 78.1, 132.7 81.7 C 129.6 85.5, 130.2 89.2, 134.1 90.5 C 136.4 91.3, 138.3 90.4, 140.6 87.5 C 141.4 86.5, 149.3 77, 158.1 66.4 C 166.9 55.9, 174.8 46.4, 175.7 45.3 C 178.6 41.7, 177.4 37.3, 173.3 36.7 C 171.7 36.4, 171.2 36.6, 169.5 38.1 Z" },
];

/** Opacidad de la raya tenue que marca lo que falta pintar mientras se tira. */
export const DIM_OPACITY = 0.2;

// Tiempos desde que se suelta (s).
const MORPH_S = 0.46;
const SHINE_START_S = 0.44;
const SHINE_S = 0.8;
/** Pausa entre un brillo y el siguiente si la carga sigue. */
const SHINE_PAUSE_S = 0.6;
// Tiempos de la salida (s): se cierran en la raya y la raya se afina y se va.
const CLOSE_S = 0.24;
const VANISH_START_S = 0.21;
const VANISH_S = 0.18;

/** Tiempo mínimo que se muestra al soltar: los lentes armados y un brillo entero, aunque la recarga sea instantánea (ms). */
export const LENSES_MIN_MS = Math.round((SHINE_START_S + SHINE_S) * 1000) + 60;
/** Lo que tarda en cerrarse y desaparecer al terminar (ms). */
export const LENSES_EXIT_MS = Math.round((VANISH_START_S + VANISH_S) * 1000);

/** Inclinación del brillo (dx/dy), la misma de las rayitas del logo. */
export const SHINE_SLANT = 0.82;
const SHINE_TRAVEL = 470;

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (t: number, start: number, length: number) => clamp((t - start) / length);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const easeSine = (u: number) => (1 - Math.cos(Math.PI * u)) / 2;
const n = (v: number) => Number(v.toFixed(1));
const r3 = (v: number) => Number(v.toFixed(3));

const FIRST_X = COLUMNS[0][0];
const LAST_X = COLUMNS[COLUMNS.length - 1][0];

/** Contorno a mitad de camino: `morph` 0 = raya, 1 = lentes del logo. */
export function lensesPath(morph: number) {
  const m = clamp(morph);
  const across = easeInOut(clamp(m * 1.15));
  const above = easeInOut(clamp(m * 1.25));
  const below = easeInOut(clamp((m - 0.06) / 0.94));
  const top: string[] = [];
  const bottom: string[] = [];
  for (const [x, y0, y1] of COLUMNS) {
    const barX = lerp(-BAR_HALF, BAR_HALF, (x - FIRST_X) / (LAST_X - FIRST_X));
    // Media altura de la raya en esa columna: las puntas son redondas.
    const inset = Math.max(0, BAR_RADIUS - (BAR_HALF - Math.abs(barX)));
    const half = Math.sqrt(Math.max(0, BAR_RADIUS ** 2 - inset ** 2));
    const px = n(lerp(barX, x, across));
    top.push(`${px},${n(lerp(LENS_CENTER_Y - half, y0, above))}`);
    bottom.push(`${px},${n(lerp(LENS_CENTER_Y + half, y1, below))}`);
  }
  return `M${top.join("L")}L${bottom.reverse().join("L")}Z`;
}

/** La raya pintada desde la punta izquierda hasta `painted` (0 a 1). */
function barPath(painted: number) {
  const left = -BAR_HALF;
  const right = Math.max(left + 2 * BAR_RADIUS, lerp(-BAR_HALF, BAR_HALF, painted));
  const r = BAR_RADIUS;
  return `M${left + r},${LENS_CENTER_Y - r}L${n(right - r)},${LENS_CENTER_Y - r}A${r},${r} 0 0 1 ${n(right - r)},${LENS_CENTER_Y + r}L${left + r},${LENS_CENTER_Y + r}A${r},${r} 0 0 1 ${left + r},${LENS_CENTER_Y - r}Z`;
}

export interface LensesFrame {
  /** Contorno lima. */
  shapeD: string;
  /** 0 mientras no hay nada pintado. */
  shapeOpacity: number;
  /** Opacidad de la raya tenue de fondo (lo que falta pintar). */
  dimOpacity: number;
  /** Corrimiento horizontal del brillo. */
  shineX: number;
  shineOpacity: number;
  /** Cuánto se ve cada rayita de `LENS_MARKS`. */
  marks: number[];
  /** Cuánto se aplastan las rayitas contra la raya mientras los lentes se cierran. */
  marksScaleY: number;
  /** Grosor y opacidad de todo el dibujo: la raya se afina hasta irse. */
  scaleY: number;
  opacity: number;
}

const NO_MARKS = LENS_MARKS.map(() => 0);

/** Mientras se tira: la raya se pinta de izquierda a derecha según cuánto se tiró (0 a 1). */
export function pullFrame(progress: number): LensesFrame {
  const p = clamp(progress);
  return {
    shapeD: p >= 1 ? lensesPath(0) : barPath(p),
    shapeOpacity: p > 0 ? 1 : 0,
    dimOpacity: p >= 1 ? 0 : DIM_OPACITY,
    shineX: -SHINE_TRAVEL,
    shineOpacity: 0,
    marks: NO_MARKS,
    marksScaleY: 1,
    scaleY: 1,
    opacity: 1,
  };
}

/** Después de soltar, a `t` segundos: la raya pasa a ser los lentes y el brillo los cruza, una y otra vez. */
export function refreshFrame(t: number): LensesFrame {
  const since = t - SHINE_START_S;
  const cycle = since < 0 ? 0 : since % (SHINE_S + SHINE_PAUSE_S);
  const shineX = lerp(-SHINE_TRAVEL, SHINE_TRAVEL, easeSine(clamp(cycle / SHINE_S)));
  const firstPassDone = since >= SHINE_S;
  return {
    ...pullFrame(1),
    shapeD: lensesPath(seg(t, 0, MORPH_S)),
    shineX: n(shineX),
    shineOpacity: since > 0 && cycle < SHINE_S ? 1 : 0,
    // El primer brillo las va marcando al pasar; después quedan.
    marks: LENS_MARKS.map(({ at }) => (firstPassDone ? 1 : r3(clamp((shineX - 30 - at) / 24)))),
  };
}

/** Al irse, a `t` segundos de terminar la carga, desde el cuadro en que estaba (`refreshedFor` s después de soltar). */
export function exitFrame(t: number, refreshedFor: number): LensesFrame {
  const close = seg(t, 0, CLOSE_S);
  const vanish = seg(t, VANISH_START_S, VANISH_S);
  const from = refreshFrame(refreshedFor);
  const visible = clamp(1 - close / 0.6);
  return {
    ...from,
    shapeD: lensesPath(seg(refreshedFor, 0, MORPH_S) * (1 - close)),
    shineOpacity: r3(from.shineOpacity * visible),
    marks: from.marks.map((m) => r3(m * visible)),
    marksScaleY: r3(1 - easeInOut(close)),
    scaleY: r3(1 - 0.85 * vanish),
    opacity: r3(1 - vanish),
  };
}

/** Cuadro quieto para `prefers-reduced-motion`: los lentes armados, con sus rayitas y sin brillo. */
export function stillFrame(): LensesFrame {
  return refreshFrame(SHINE_START_S + SHINE_S);
}
