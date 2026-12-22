/**
 * Movimiento de la nube de puntos de "Localizar" (`LocateParticles`): cuánto se abre según la señal y cómo gira con el
 * teléfono. Lógica pura, sin canvas ni React, para probarla con `node --test` (`locateMotion.test.mjs`).
 *
 * Mathi (20/12): cuando la nube se abre porque se pierde la señal tiene que hacerlo con una transición (antes cambiaba
 * de un cuadro al otro), y al girar el teléfono tiene que girar también, pero más lento que la O concentrada.
 */

export type ParticlesMood = "connecting" | "weak" | "ranging" | "reconnecting" | "dim" | "steady";

/** Cómo se ve la nube en cada estado. Los valores se interpolan cuadro a cuadro (`stepLook`), nunca de golpe. */
export interface MoodLook {
  /** Cuánto se separa cada punto de la O (multiplica su desvío propio). */
  scatter: number;
  /** Temblor de cada punto, en unidades del diseño (320 × 320). */
  amp: number;
  /** 0: titileo suave; 1: el titileo marcado de la señal débil. */
  flicker: number;
  /** Cuánto respira la O (fracción del radio). */
  breath: number;
  /** Opacidad de los puntos (0,35 con el amigo sin root abierto). */
  alpha: number;
}

const LOOKS: Record<ParticlesMood, MoodLook> = {
  connecting: { scatter: 1.15, amp: 3.2, flicker: 0, breath: 0.03, alpha: 1 },
  weak: { scatter: 1.7, amp: 7, flicker: 1, breath: 0.012, alpha: 1 },
  ranging: { scatter: 0.75, amp: 3.2, flicker: 0, breath: 0.012, alpha: 1 },
  // Se cortó la señal después de medir: más abierta que con distancia, sin llegar al desorden de la señal débil.
  reconnecting: { scatter: 1.35, amp: 5, flicker: 0.45, breath: 0.02, alpha: 0.9 },
  dim: { scatter: 1, amp: 3.2, flicker: 0, breath: 0.012, alpha: 0.35 },
  steady: { scatter: 1, amp: 3.2, flicker: 0, breath: 0.012, alpha: 1 },
};

export function moodLook(mood: ParticlesMood): MoodLook {
  return { ...LOOKS[mood] };
}

/** Al abrirse (se pierde la señal), despacio: un corte corto casi no se nota. */
export const LOOSEN_MS = 700;
/** Al juntarse (vuelve la señal), más rápido: se siente que respondió. */
export const TIGHTEN_MS = 400;
/** Respiración y opacidad. */
export const FADE_MS = 400;

/** Acerca `current` a `target` con una constante de tiempo `tau` (ms), sin pasarse. */
export function approach(current: number, target: number, dtMs: number, tauMs: number): number {
  if (tauMs <= 0) return target;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dtMs) / tauMs));
}

/** Un paso de la transición entre dos estados. Con "reducir movimiento", directo al nuevo. */
export function stepLook(current: MoodLook, target: MoodLook, dtMs: number, reduce: boolean): MoodLook {
  if (reduce) return { ...target };
  const loose = (key: "scatter" | "amp" | "flicker") =>
    approach(current[key], target[key], dtMs, target[key] > current[key] ? LOOSEN_MS : TIGHTEN_MS);
  return {
    scatter: loose("scatter"),
    amp: loose("amp"),
    flicker: loose("flicker"),
    breath: approach(current.breath, target.breath, dtMs, FADE_MS),
    alpha: approach(current.alpha, target.alpha, dtMs, FADE_MS),
  };
}

/** 0: la O concentrada (con distancia); 1: la nube abierta de la señal débil. */
export function looseness(scatter: number): number {
  const tight = LOOKS.ranging.scatter;
  const open = LOOKS.weak.scatter;
  return Math.max(0, Math.min(1, (scatter - tight) / (open - tight)));
}

/** La O concentrada sigue al teléfono casi al instante. */
export const RING_FOLLOW_MS = 160;
/** La nube abierta lo sigue más lento (cada punto un poco distinto, ver `particleRotation`). */
export const LOOSE_FOLLOW_MS = 700;
/** Sin brújula, la O gira sola así de despacio (rad/s). */
export const SPIN_RAD_PER_S = 0.12;

export interface RingRotation {
  /** Hacia dónde tiene que quedar la O (rad, sin envolver: nunca da la vuelta larga al cruzar el norte). */
  target: number;
  /** La O concentrada. */
  fast: number;
  /** La nube abierta. */
  slow: number;
}

export function initialRotation(headingDeg: number | null): RingRotation {
  const target = headingDeg === null ? 0 : (-headingDeg * Math.PI) / 180;
  return { target, fast: target, slow: target };
}

/** La diferencia más corta de `from` a `to`, en rad (−π a π). */
export function shortestRad(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/**
 * Un paso del giro: la O queda fija en el mundo (gira al revés que el teléfono) en todos los estados, no solo con
 * distancia. Sin brújula gira sola, despacio. Con "reducir movimiento", sin giro propio ni demora.
 */
export function stepRotation(rot: RingRotation, headingDeg: number | null, dtMs: number, reduce: boolean): RingRotation {
  let target = rot.target;
  if (headingDeg !== null && Number.isFinite(headingDeg)) target += shortestRad(target, (-headingDeg * Math.PI) / 180);
  else if (!reduce) target += (Math.max(0, dtMs) / 1000) * SPIN_RAD_PER_S;
  if (reduce) return { target, fast: target, slow: target };
  return {
    target,
    fast: approach(rot.fast, target, dtMs, RING_FOLLOW_MS),
    slow: approach(rot.slow, target, dtMs, LOOSE_FOLLOW_MS),
  };
}

/**
 * Cuánto se queda atrás cada punto de la O concentrada al girar (de lo que se queda la nube abierta). Sin esto la O
 * giraba como un bloque y, como es casi igual para todos lados, no se notaba que giraba (Mathi, 22/12).
 */
export const TIGHT_DRAG = 0.12;

/**
 * El giro de un punto: concentrada, el de la O con un poco de arrastre (`TIGHT_DRAG`); abierta, se queda atrás hacia el
 * giro lento según `lag` (0,6 a 1, uno por punto), así la nube sigue al teléfono con inercia y no como un bloque rígido.
 */
export function particleRotation(rot: RingRotation, loose: number, lag: number): number {
  const drag = TIGHT_DRAG + (1 - TIGHT_DRAG) * Math.max(0, Math.min(1, loose));
  return rot.fast + (rot.slow - rot.fast) * drag * lag;
}

/**
 * Mezcla dos estados (0: `from`, 1: `to`). La O sostenida sin lecturas nuevas se va abriendo de a poco hacia
 * "Recuperando la señal…" (`fade`), así la señal que baja se ve en la nube desde el primer segundo y no de golpe.
 */
export function blendLook(from: MoodLook, to: MoodLook, k: number): MoodLook {
  const t = Math.max(0, Math.min(1, k));
  const at = (key: keyof MoodLook) => from[key] + (to[key] - from[key]) * t;
  return { scatter: at("scatter"), amp: at("amp"), flicker: at("flicker"), breath: at("breath"), alpha: at("alpha") };
}
