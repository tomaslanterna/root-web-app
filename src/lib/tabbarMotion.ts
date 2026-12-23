/**
 * Movimiento de la burbuja de la tabbar mobile, como la de WhatsApp / iOS 26 (Mathi, 18/12; diseño y medidas en
 * `tabbar/rediseno-whatsapp/` de los archivos del proyecto).
 *
 * La burbuja tiene dos bordes, cada uno con su resorte. El borde que se aleja del centro ("adelante") usa un resorte
 * rápido y el otro uno más lento que se pasa apenas: de ahí salen solos el estiramiento al viajar (como una gota) y el
 * rebote al llegar, tanto al tocar como al arrastrar. Al tocar, primero se levanta (crece y pasa a vidrio) y después
 * viaja; al llegar se vuelve a apoyar negra y el lima entra en la pestaña nueva.
 *
 * Es lógica pura: avanza con pasos fijos según el tiempo que se le pasa (en segundos), así da igual si la pantalla va a
 * 60, 120 o 30 Hz. Quien dibuja (useTabBubble) aplica el resultado solo con transform y opacity.
 */

export interface BubbleGeometry {
  /** Ancho de cada pestaña (pt). */
  slot: number;
  /** Relleno lateral de la barra (pt), antes de la primera pestaña. */
  pad: number;
  /** Alto de la barra (pt). */
  barH: number;
  count: number;
  rest: { w: number; h: number };
  lifted: { w: number; h: number };
  /** Aumento de los íconos bajo la burbuja levantada. */
  mag: number;
}

export interface BubbleFrame {
  /** Bordes izquierdo y derecho, en pt desde el borde izquierdo de la barra. */
  left: number;
  right: number;
  /** Alto actual de la burbuja. */
  height: number;
  /** 0 = negra y apoyada, 1 = vidrio claro. */
  glass: number;
  /** Opacidad extra de la burbuja negra (solo el modo de menos movimiento la usa para aparecer). */
  fade: number;
  /** Por pestaña: cuánto lima tiene (0 a 1), escala y corrimiento horizontal (lupa). */
  items: { tint: number; scale: number; dx: number }[];
  /** La pestaña donde termina la burbuja. */
  index: number;
  settled: boolean;
}

interface Spring {
  response: number;
  zeta: number;
}

/** response = período en segundos (como `.spring(response:dampingFraction:)` de SwiftUI), zeta = amortiguación. */
export const SPRINGS = {
  lead: { response: 0.28, zeta: 0.9 },
  trail: { response: 0.42, zeta: 0.66 },
  dragLead: { response: 0.2, zeta: 0.85 },
  dragTrail: { response: 0.33, zeta: 0.75 },
  releaseLead: { response: 0.2, zeta: 1 },
  releaseTrail: { response: 0.26, zeta: 0.9 },
  lift: { response: 0.16, zeta: 0.9 },
  settle: { response: 0.2, zeta: 1 },
} satisfies Record<string, Spring>;

export const TIMING = {
  /** iOS responde ~25 ms después del toque. */
  pressDelay: 0.025,
  /** De negra a vidrio. */
  glassIn: 0.045,
  /** Se levanta en el lugar antes de salir. */
  liftFirst: 0.05,
  /** Cuánto sigue levantada: salto de 1 pestaña y de 2 o más. */
  engaged1: 0.22,
  engagedN: 0.26,
  glassOutDelay: 0.03,
  glassOut: 0.2,
  /** El lima entra en la pestaña nueva y se va de la vieja. */
  tintIn: 0.18,
  tintOut: 0.1,
  /** Al soltar el arrastre queda de vidrio un instante antes de apoyarse. */
  releaseHold: 0.12,
  /** Menos movimiento: la burbuja aparece en su lugar con un fundido. */
  reducedFade: 0.15,
};

/** Alto de la barra grande y de la achicada: entre los dos, la burbuja se interpola. */
const BAR_H_BIG = 60;
const BAR_H_COMPACT = 46;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const smoothstep = (a: number, b: number, x: number) => smooth((x - a) / (b - a));

/**
 * Medidas de la burbuja según el tamaño real de la barra. Grande (60 pt): 76 × 48 apoyada en una pestaña de 84 pt,
 * 94 × 64 levantada. Achicada (46 pt): 52 × 38 y 64 × 52.
 */
export function bubbleGeometry(barW: number, barH: number, count = 4, pad = 6): BubbleGeometry {
  const slot = Math.max(1, (barW - 2 * pad) / count);
  const t = clamp((barH - BAR_H_COMPACT) / (BAR_H_BIG - BAR_H_COMPACT), 0, 1);
  const restW = Math.max(8, slot - lerp(6, 7.5, t));
  const restH = lerp(38, 48, t);
  return {
    slot,
    pad,
    barH,
    count,
    rest: { w: restW, h: restH },
    lifted: { w: restW + lerp(12, 14, t), h: restH + lerp(14, 16, t) },
    mag: lerp(1.18, 1.16, t),
  };
}

interface SpringState {
  x: number;
  v: number;
}

function stepSpring(s: SpringState, target: number, p: Spring, dt: number) {
  const w = (2 * Math.PI) / p.response;
  const a = w * w * (target - s.x) - 2 * p.zeta * w * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}

type Mode = "tap" | "drag" | "release" | "slide";

const DT = 1 / 600;
/** Si pasa más que esto sin cuadros (app en segundo plano), se salta al final en vez de simular todo. */
const MAX_GAP = 0.5;

export interface TabMotion {
  /** Tocar otra pestaña (o llegar a ella por ruta, gesto o botón atrás). */
  tap(index: number, t: number): void;
  /** Poner la burbuja en una pestaña sin animar (al volver desde una pantalla sin pestaña). */
  jump(index: number, t: number): void;
  /** Agarrar la burbuja con el dedo en x (pt desde el borde izquierdo de la barra). */
  grab(x: number, t: number): void;
  dragTo(x: number, t: number): void;
  /**
   * Acompañar el gesto que pasa de una pantalla a otra (useTabPager): `position` en pestañas (1,5 = entre la segunda y la
   * tercera). La burbuja va apoyada, sin levantarse, y el lima pasa de una pestaña a la otra según cuánto la tapa.
   */
  slide(position: number, t: number): void;
  /** Se soltó ese gesto: termina de llegar a la pestaña. */
  slideEnd(index: number, t: number): void;
  /** Soltar sobre una pestaña. */
  release(index: number, t: number): void;
  setGeometry(g: BubbleGeometry): void;
  setReduced(reduced: boolean): void;
  frame(t: number): BubbleFrame;
  readonly index: number;
}

export function createTabMotion(geometry: BubbleGeometry, start: number, options: { reduced?: boolean } = {}): TabMotion {
  let g = geometry;
  let reduced = options.reduced ?? false;
  const center = (i: number) => g.pad + g.slot * (i + 0.5);
  const startIndex = clamp(start, 0, g.count - 1);

  const L: SpringState = { x: center(startIndex) - g.rest.w / 2, v: 0 };
  const R: SpringState = { x: center(startIndex) + g.rest.w / 2, v: 0 };
  const lift: SpringState = { x: 0, v: 0 };
  let now = 0;
  let mode: Mode = "tap";
  let index = startIndex;
  let target = center(startIndex);
  let prevTarget = target;
  let moveAt = -Infinity;
  let engageAt = -Infinity;
  let engagedUntil = -Infinity;
  let dragging = false;
  let dragX = target;
  /** El lima sigue a la burbuja (gesto entre pantallas) en vez de entrar por tiempo. */
  let tintFollows = false;
  let glassFrom = 0;
  let glassTo = 0;
  let glassT0 = -Infinity;
  let glassDur = 1;
  let glassOutArmed = false;
  let tintInT0 = -Infinity; // cuándo empieza a entrar el lima en `index`
  let tintOutIndex = -1;
  let tintOutT0 = -Infinity;
  let fadeT0 = -Infinity;

  const glassAt = (t: number) => {
    const k = clamp((t - glassT0) / glassDur, 0, 1);
    return lerp(glassFrom, glassTo, glassTo > glassFrom ? k : smooth(k));
  };
  const setGlass = (t: number, to: number, delay: number, dur: number) => {
    glassFrom = glassAt(t);
    glassTo = to;
    glassT0 = t + delay;
    glassDur = dur;
  };
  const dragCenter = (x: number) => {
    // La burbuja agrandada sobresale como mucho 2 pt de cada punta de la barra.
    const edge = g.lifted.w / 2 - 2;
    return clamp(x, edge, g.pad * 2 + g.slot * g.count - edge);
  };
  const tintOut = (t: number) => {
    tintOutIndex = index;
    tintOutT0 = t;
  };

  function snapTo(i: number) {
    target = prevTarget = center(i);
    L.x = target - g.rest.w / 2;
    R.x = target + g.rest.w / 2;
    L.v = R.v = 0;
    lift.x = lift.v = 0;
  }

  function settled(t: number) {
    const hw = g.rest.w / 2;
    return (
      !dragging &&
      t >= engagedUntil &&
      Math.abs(L.x - (target - hw)) < 0.3 &&
      Math.abs(R.x - (target + hw)) < 0.3 &&
      Math.abs(L.v) < 4 &&
      Math.abs(R.v) < 4 &&
      Math.abs(lift.x) < 0.01 &&
      Math.abs(lift.v) < 0.1 &&
      glassAt(t) === 0 &&
      t >= tintInT0 + TIMING.tintIn &&
      t >= tintOutT0 + TIMING.tintOut &&
      t >= fadeT0 + TIMING.reducedFade
    );
  }

  function advance(t: number) {
    if (t <= now) return;
    if (t - now > MAX_GAP) {
      // Volvió de segundo plano: todo queda donde iba a terminar.
      if (!dragging) {
        snapTo(index);
        engagedUntil = Math.min(engagedUntil, t);
        glassFrom = glassTo = 0;
        glassOutArmed = false;
      }
      now = t;
      return;
    }
    while (now < t - 1e-9) {
      const dt = Math.min(DT, t - now);
      const engaged = now >= engageAt && now < engagedUntil;
      if (glassOutArmed && now >= engagedUntil) {
        glassOutArmed = false;
        setGlass(now, 0, TIMING.glassOutDelay, TIMING.glassOut);
      }
      if (reduced) {
        const c = mode === "slide" ? dragX : dragging ? dragCenter(dragX) : target;
        L.x = c - g.rest.w / 2;
        R.x = c + g.rest.w / 2;
        L.v = R.v = lift.x = lift.v = 0;
        now += dt;
        continue;
      }
      stepSpring(lift, engaged ? 1 : 0, engaged ? SPRINGS.lift : SPRINGS.settle, dt);
      const lifted = clamp(lift.x, 0, 1.2);
      const hw = lerp(g.rest.w, g.lifted.w, lifted) / 2;
      const c = mode === "slide" ? dragX : dragging ? dragCenter(dragX) : mode === "tap" && now < moveAt ? prevTarget : target;
      const [lead, trail] =
        mode === "drag" || mode === "slide"
          ? [SPRINGS.dragLead, SPRINGS.dragTrail]
          : mode === "release"
            ? [SPRINGS.releaseLead, SPRINGS.releaseTrail]
            : [SPRINGS.lead, SPRINGS.trail];
      const mid = (L.x + R.x) / 2;
      const lt = c - hw;
      const rt = c + hw;
      // Un borde va "adelante" si se aleja del centro de la burbuja.
      stepSpring(L, lt, lt < L.x || lt < mid - hw ? lead : trail, dt);
      stepSpring(R, rt, rt > R.x || rt > mid + hw ? lead : trail, dt);
      now += dt;
    }
  }

  return {
    get index() {
      return index;
    },
    tap(to, t) {
      advance(t);
      const next = clamp(to, 0, g.count - 1);
      if (next === index && !dragging) return;
      dragging = false;
      tintFollows = false;
      tintOut(t);
      const dist = Math.abs(next - index);
      index = next;
      prevTarget = mode === "tap" && now < moveAt ? prevTarget : (L.x + R.x) / 2;
      target = center(next);
      mode = "tap";
      if (reduced) {
        fadeT0 = t;
        tintInT0 = t;
        return;
      }
      // Otro toque con la burbuja todavía levantada: sigue levantada y cambia de rumbo en el acto.
      const stillUp = now >= engageAt && now < engagedUntil;
      if (!stillUp) engageAt = t + TIMING.pressDelay;
      moveAt = stillUp ? t : engageAt + TIMING.liftFirst;
      engagedUntil = Math.max(t, engageAt) + (dist === 1 ? TIMING.engaged1 : TIMING.engagedN);
      glassOutArmed = true;
      if (!stillUp) setGlass(t, 1, TIMING.pressDelay, TIMING.glassIn);
      else setGlass(t, 1, 0, TIMING.glassIn);
      tintInT0 = engagedUntil + 0.04;
    },
    jump(to, t) {
      advance(t);
      index = clamp(to, 0, g.count - 1);
      dragging = false;
      tintFollows = false;
      mode = "tap";
      snapTo(index);
      engagedUntil = engageAt = moveAt = -Infinity;
      glassFrom = glassTo = 0;
      glassOutArmed = false;
      tintInT0 = -Infinity;
      tintOutIndex = -1;
    },
    grab(x, t) {
      advance(t);
      dragging = true;
      tintFollows = false;
      mode = "drag";
      dragX = x;
      engageAt = t + TIMING.pressDelay;
      engagedUntil = Infinity;
      glassOutArmed = false;
      setGlass(t, 1, TIMING.pressDelay, TIMING.glassIn);
      tintOut(t);
      tintInT0 = Infinity;
    },
    dragTo(x, t) {
      advance(t);
      dragX = x;
    },
    slide(position, t) {
      advance(t);
      dragging = true;
      tintFollows = true;
      mode = "slide";
      dragX = center(clamp(position, 0, g.count - 1));
      engageAt = engagedUntil = -Infinity;
      glassOutArmed = false;
      if (glassTo !== 0) setGlass(t, 0, 0, TIMING.glassOut);
    },
    slideEnd(to, t) {
      advance(t);
      if (mode !== "slide") return;
      dragging = false;
      index = clamp(to, 0, g.count - 1);
      target = prevTarget = center(index);
      mode = "release";
      tintInT0 = -Infinity;
      tintOutIndex = -1;
    },
    release(to, t) {
      advance(t);
      if (!dragging) return;
      dragging = false;
      index = clamp(to, 0, g.count - 1);
      target = prevTarget = center(index);
      mode = "release";
      engagedUntil = t + (reduced ? 0 : TIMING.releaseHold);
      glassOutArmed = true;
      tintInT0 = engagedUntil + 0.04;
      if (reduced) fadeT0 = t;
    },
    setGeometry(next) {
      const old = g;
      g = next;
      if (old.slot === next.slot && old.pad === next.pad && old.rest.w === next.rest.w && old.barH === next.barH) return;
      // Misma posición relativa: el centro en pestañas y el ancho en proporción al de reposo.
      const k = next.slot / old.slot;
      const remap = (x: number) => next.pad + (x - old.pad) * k;
      const mid = (L.x + R.x) / 2;
      const half = ((R.x - L.x) / 2) * (next.rest.w / old.rest.w);
      L.x = remap(mid) - half;
      R.x = remap(mid) + half;
      L.v *= k;
      R.v *= k;
      target = remap(target);
      prevTarget = remap(prevTarget);
      dragX = remap(dragX);
    },
    setReduced(value) {
      reduced = value;
    },
    frame(t) {
      advance(t);
      const lifted = clamp(lift.x, 0, 1.2);
      const glass = reduced ? (dragging ? 1 : glassAt(t)) : glassAt(t);
      const left = L.x;
      const right = Math.max(R.x, L.x + 16);
      const w = right - left;
      const wTarget = lerp(g.rest.w, g.lifted.w, lifted);
      // Estirada se afina, aplastada se abomba (conserva más o menos el volumen).
      const squash = clamp(1 - 0.5 * (w / wTarget - 1), 0.82, 1.14);
      const height = lerp(g.rest.h, g.lifted.h, lifted) * squash;
      const cx = (left + right) / 2;
      const mag = reduced ? 1 : 1 + (g.mag - 1) * clamp(lifted, 0, 1);
      const items = Array.from({ length: g.count }, (_, i) => {
        let tint = 0;
        // -Infinity: ya estaba asentada en lima; Infinity: todavía no entra (arrastrando).
        if (i === index) tint = tintInT0 === -Infinity ? 1 : easeOut((t - tintInT0) / TIMING.tintIn);
        if (i === tintOutIndex) tint = Math.max(tint, 1 - easeOut((t - tintOutT0) / TIMING.tintOut));
        if (reduced && i === index && Number.isFinite(tintInT0)) tint = easeOut((t - tintInT0) / TIMING.reducedFade);
        if (tintFollows) tint = clamp(1 - Math.abs(center(i) - cx) / g.slot, 0, 1);
        // Lupa: cada pestaña se agranda y se corre hacia afuera según cuánto la tapa la burbuja.
        const c = center(i);
        const cover = 1 - smoothstep(0.18 * w, 0.72 * w, Math.abs(c - cx));
        const k = cover * glass;
        return { tint: clamp(tint, 0, 1), scale: 1 + (mag - 1) * k, dx: (c - cx) * (mag - 1) * k };
      });
      const fade = reduced && !dragging ? easeOut((t - fadeT0) / TIMING.reducedFade) : 1;
      return { left, right, height, glass, fade, items, index, settled: settled(t) };
    },
  };
}
