/**
 * Loader de la boca de root ("Natural v4" del diseño en Claude Design): una raya que se dibuja como barra de carga,
 * se transforma en la boca del isotipo, aparece la pera desde el centro y la boca hace dos veces la "cara de asco"
 * del buen beat (124 BPM). En cada golpe la comisura derecha sube y la punta de adelante (izquierda) baja y se abre,
 * 45 ms después y con menos fuerza, como un labio que se frunce entero. Solo se deforman las curvas: nada cae, rebota
 * ni se traslada. La pera copia el desplazamiento de la boca que tiene encima, así las dos líneas se mueven juntas.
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
// Boca con el gesto derecho al máximo: la comisura derecha sube y se curva.
const XS = [17, 50, 110, 188, 226, 250, 274, 306, 326, 338];
const STANK = [176, 136, 113, 111, 113, 126, 123, 113, 54, 18];
// Peso del gesto derecho en cada punto: nada en la punta de adelante, crece por el centro.
const RIGHT_W = [0, 0, 0, 0.35, 0.65, 0.9, 1, 1, 1, 1];
// Punta de adelante en el golpe: baja y se abre hacia afuera, y se apaga hacia el centro (la curva no se quiebra).
const LEFT_DX = [-8, -6, -2.5, -0.6, 0, 0, 0, 0, 0, 0];
const LEFT_DY = [13, 9.5, 4.5, 1.6, 0.4, 0, 0, 0, 0, 0];
/** La punta de adelante llega este tiempo después que la derecha (s). */
export const LEFT_LAG_S = 0.045;
// Pera (labio de abajo), un tramo cúbico: x0,y0, x1,y1, x2,y2, x3,y3.
const LIP = [90, 207, 115, 216, 155, 218, 188, 202];

const BEAT = 60 / 124;
/** Cuándo arranca el primer golpe, desde que se suelta el gesto (s). */
export const FIRST_BEAT_S = 0.62;
/** Mientras siga cargando, los dos golpes se repiten cada este tiempo (s). */
export const BEAT_CYCLE_S = 1.6;

// [momento dentro del ciclo, fuerza, peso del lado derecho]: el segundo golpe un poco más intenso.
const BEATS: Array<[number, number, number]> = [
  [0, 0.92, 1],
  [BEAT, 1, 1.08],
];

/** Tiempo mínimo que se muestra al soltar: transformación, pera y los dos golpes completos (ms). */
export const MOUTH_MIN_MS = Math.round((FIRST_BEAT_S + BEAT + 0.46) * 1000);

const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const easeOut = (u: number) => 1 - Math.pow(1 - u, 3);
const easeInOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const n = (v: number) => Number(v.toFixed(1));

interface Beat {
  /** Tensión del lado derecho (0 a ~1,1). */
  k: number;
  right: number;
  /** Tensión de la punta de adelante: la misma curva, `LEFT_LAG_S` después. */
  kLeft: number;
}

/** Tensión a `t` s: sube rápido en el golpe y se suelta más lento, como respirando. */
function tension(t: number): { k: number; right: number } {
  const out = { k: 0, right: 1 };
  if (t < FIRST_BEAT_S) return out;
  const c = (t - FIRST_BEAT_S) % BEAT_CYCLE_S;
  for (const [at, force, right] of BEATS) {
    const d = c - at;
    if (d < 0) continue;
    const v = (d < 0.08 ? easeOut(d / 0.08) : 1 - easeInOut(clamp((d - 0.08) / 0.38))) * force;
    if (v >= out.k * 0.6) out.right = right;
    out.k = Math.max(out.k, v);
  }
  return out;
}

/** El gesto a `t` segundos de soltar. */
export function beatAt(t: number): Beat {
  const { k, right } = tension(t);
  // Microvariación para que no se vea mecánico.
  return { k: k + 0.04 * Math.sin(t * 9.3) * k, right, kLeft: tension(t - LEFT_LAG_S).k };
}

/** Cuánto se corre cada punto de la boca (dx, dy) por el gesto: lado derecho + punta de adelante. */
function shifts(b: Beat): Array<[number, number]> {
  return X.map((x, i) => {
    const wr = RIGHT_W[i] * b.k * b.right;
    return [(XS[i] - x) * wr + LEFT_DX[i] * b.kLeft, (STANK[i] - MOUTH[i]) * wr + LEFT_DY[i] * b.kLeft];
  });
}

/** Puntos de la boca: `bend` 0 = raya recta, 1 = boca; `b` = el gesto. */
export function mouthPoints(bend: number, b: Beat): Array<[number, number]> {
  const d = shifts(b);
  return X.map((x, i) => [n(x + d[i][0]), n(LINE_Y + (MOUTH[i] - LINE_Y) * bend + d[i][1])]);
}

/** Cuánto se corre la boca (dx, dy) por el gesto a la altura `px`. */
function mouthShift(px: number, d: Array<[number, number]>): [number, number] {
  for (let j = 0; j < X.length - 1; j++) {
    if (px <= X[j + 1] || j === X.length - 2) {
      const u = clamp((px - X[j]) / (X[j + 1] - X[j]));
      return [d[j][0] + (d[j + 1][0] - d[j][0]) * u, d[j][1] + (d[j + 1][1] - d[j][1]) * u];
    }
  }
  return [0, 0];
}

export function mouthPath(bend: number, b: Beat) {
  const p = mouthPoints(bend, b).map(([x, y]) => `${x},${y}`);
  return `M${p[0]} C${p[1]} ${p[2]} ${p[3]} C${p[4]} ${p[5]} ${p[6]} C${p[7]} ${p[8]} ${p[9]}`;
}

export function lipPath(b: Beat) {
  const p: string[] = [];
  const d = shifts(b);
  for (let i = 0; i < LIP.length; i += 2) {
    const [dx, dy] = mouthShift(LIP[i], d);
    p.push(`${n(LIP[i] + dx)},${n(LIP[i + 1] + dy)}`);
  }
  return `M${p[0]} C${p[1]} ${p[2]} ${p[3]}`;
}

export interface MouthFrame {
  mainD: string;
  /** stroke-dashoffset de la raya con pathLength=1: 1 vacía, 0 completa. */
  fillOffset: number;
  /** Opacidad del riel de fondo de la barra. */
  trackOpacity: number;
  stroke: number;
  lipD: string;
  /** stroke-dasharray de la pera con pathLength=1: se dibuja desde el centro hacia los costados (con `lipOffset`). */
  lipDash: string;
  /**
   * stroke-dashoffset de la pera: centra el tramo dibujado. No se usa un dash vacío al principio (`0 gap largo 1`)
   * porque un dash de largo 0 con punta redonda pinta un punto en la punta izquierda.
   */
  lipOffset: number;
  /**
   * 0 mientras la pera no empezó a dibujarse. Hace falta porque un trazo de largo 0 con punta redonda igual pinta
   * dos puntitos: mientras se tira solo tiene que verse la raya.
   */
  lipOpacity: number;
}

const REST: Beat = { k: 0, right: 1, kLeft: 0 };

/** Mientras se tira: la raya se dibuja según cuánto se tiró (0 a 1). */
export function pullFrame(progress: number): MouthFrame {
  const p = clamp(progress);
  return {
    mainD: mouthPath(0, REST),
    fillOffset: Number((1 - p).toFixed(3)),
    trackOpacity: 0.18,
    stroke: 26,
    lipD: lipPath(REST),
    lipDash: "0 1",
    lipOffset: 0,
    lipOpacity: 0,
  };
}

/** Después de soltar, a `t` segundos: se vuelve boca, aparece la pera y hace los golpes en loop. */
export function refreshFrame(t: number): MouthFrame {
  const bend = easeInOut(seg(t, 0, 0.45));
  const lip = easeInOut(seg(t, 0.3, 0.6));
  const b = beatAt(t);
  return {
    mainD: mouthPath(bend, b),
    fillOffset: 0,
    trackOpacity: Number((0.18 * (1 - bend)).toFixed(3)),
    stroke: n(26 + 28 * bend + 3 * b.k),
    lipD: lipPath(b),
    lipDash: `${lip.toFixed(3)} 1`,
    lipOffset: Number((-(1 - lip) / 2).toFixed(3)),
    lipOpacity: lip > 0 ? 1 : 0,
  };
}

/** Cuadro quieto para `prefers-reduced-motion`: la boca armada, sin gesto. */
export function stillFrame(): MouthFrame {
  return refreshFrame(FIRST_BEAT_S - 0.01);
}
