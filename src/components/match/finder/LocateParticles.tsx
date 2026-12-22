"use client";

import { useEffect, useRef, type RefObject } from "react";
import { normalizeSigned, shownArrow, type LocateSide } from "@/lib/finderGuidance";
import { prefersReducedMotion } from "@/lib/haptics";
import {
  approach,
  blendLook,
  initialRotation,
  looseness,
  moodLook,
  particleRotation,
  stepLook,
  stepRotation,
  type ParticlesMood,
} from "@/lib/locateMotion";

export type { ParticlesMood } from "@/lib/locateMotion";

interface LocateParticlesProps {
  /** 0: la O de puntos; 1: la flecha; 2: el check. */
  shape: 0 | 1 | 2;
  /** Grados (0 = arriba, sentido horario) de la flecha. null: se queda donde estaba. */
  angle: number | null;
  /**
   * La flecha del nativo (giroscopio, 20 por segundo), leída en cada cuadro sin re-render. Con valor manda sobre
   * `angle` y se sigue más pegada (gira con el teléfono al instante); null cae a `angle`.
   */
  liveAngle?: () => number | null;
  /** Brújula: la O queda fija en el mundo (gira al revés que el teléfono) en todos los estados. */
  heading: number | null;
  mood: ParticlesMood;
  /** Flecha de GPS: gris, sin punto de objetivo ni arco (no es exacta). */
  muted: boolean;
  /**
   * 0 a 1: la flecha (o el check) es la última lectura UWB sostenida sin lecturas nuevas. Se va apagando y tiembla un
   * poco más, y el color de "adelante" se va, hasta que vuelve la señal o pasa a "Recuperando la señal…".
   */
  fade?: number;
  /** 0 a 1, cuánto del color de "adelante". Se escribe suavizado en `--locate-g` de `stageRef`. */
  greenness: number;
  /**
   * Con la flecha UWB: el color y el lado salen del ángulo que se dibuja en cada cuadro (no de `greenness`), y cada
   * cambio de lado se avisa con `onSide` (null al dejar de seguirlo). Así el texto y el lima no se quedan atrás.
   */
  followArrow?: boolean;
  onSide?: (side: LocateSide | null) => void;
  stageRef: RefObject<HTMLElement | null>;
  className?: string;
}

interface Particle {
  a: number;
  rj: number;
  size: number;
  bright: number;
  ph: number;
  sp: number;
  delay: number;
  ax: number;
  ay: number;
  /** Cuánto se queda atrás al girar con la nube abierta (0,6 a 1, ver `particleRotation`). */
  lag: number;
}

const COUNT = 480;
/** Espacio de diseño: 320 × 320, centro al medio. Se escala al tamaño real del canvas. */
const SPACE = 320;
const RING_R = 128;
const INK: Rgb = [242, 243, 239];
const ON_ACCENT: Rgb = [10, 11, 13];
const GRAY: Rgb = [169, 174, 182];
const ACCENT: Rgb = [212, 255, 0];
/** El recorrido de puntos blancos cambia de lado recién cuando la flecha pasa 10° del punto de atrás (180°). */
const ARC_FLIP_DEG = 170;
type Rgb = [number, number, number];

/**
 * Dónde va cada punto en la O: amontonados en algunos tramos y más separados en otros, sin un lado más marcado que el
 * resto (3, 5 y 7 grumos que se pisan). Parejos, la O se veía igual para todos lados y al girar el teléfono no se notaba
 * que giraba (Mathi, 22/12). La suma de las amplitudes por su frecuencia es menor que 1: el orden de los puntos no cambia.
 */
function ringAngle(u: number): number {
  return u + 0.07 * Math.sin(3 * u + 1.1) + 0.04 * Math.sin(5 * u + 4.2) + 0.025 * Math.sin(7 * u + 2.6);
}

/** 0 en los tramos más separados de la O, 1 en los más amontonados (ahí los puntos brillan más y son un poco más grandes). */
function ringClump(u: number): number {
  const spread = 1 + 0.21 * Math.cos(3 * u + 1.1) + 0.2 * Math.cos(5 * u + 4.2) + 0.175 * Math.cos(7 * u + 2.6);
  return Math.max(0, Math.min(1, (1 / spread - 0.63) / 1.2));
}

/** Puntos sobre la flecha (tronco y las dos puntas, con el ancho del trazo), siempre los mismos. */
function makeParticles(): Particle[] {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const segs = [
    [0, 72, 0, -74],
    [0, -76, -48, -30],
    [0, -76, 48, -30],
  ];
  const lens = segs.map(([x1, y1, x2, y2]) => Math.hypot(x2 - x1, y2 - y1));
  const total = lens.reduce((s, l) => s + l, 0);
  const parts: Particle[] = [];
  for (let i = 0; i < COUNT; i++) {
    const clump = ringClump((i / COUNT) * Math.PI * 2);
    let u = rnd() * total;
    let k = 0;
    while (u > lens[k] && k < 2) {
      u -= lens[k];
      k++;
    }
    const [x1, y1, x2, y2] = segs[k];
    const t = Math.min(1, u / lens[k]);
    const nx = -(y2 - y1) / lens[k];
    const ny = (x2 - x1) / lens[k];
    const off = (rnd() - 0.5) * 22;
    parts.push({
      a: ringAngle((i / COUNT) * Math.PI * 2) + (rnd() - 0.5) * 0.05,
      rj: (rnd() + rnd() + rnd() - 1.5) * 9,
      size: (0.6 + Math.pow(rnd(), 2.2) * 2) * (0.85 + 0.3 * clump),
      bright: (0.3 + rnd() * 0.7) * (0.4 + 0.6 * clump),
      ph: rnd() * Math.PI * 2,
      sp: 0.6 + rnd() * 1.6,
      delay: rnd() * 0.35,
      ax: x1 + (x2 - x1) * t + nx * off,
      ay: y1 + (y2 - y1) * t + ny * off,
      lag: 1,
    });
  }
  // Otra serie para la inercia del giro, así la forma de la O y la flecha queda igual que antes.
  seed = 31;
  for (const q of parts) q.lag = 0.6 + rnd() * 0.4;
  return parts;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as Rgb;
const rgba = (c: Rgb, alpha: number) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;

/**
 * La pieza animada de "Localizar": cientos de puntos que forman una O mientras se busca la señal, se juntan en una
 * flecha cuando UWB da la dirección y la flecha se vuelve un check al llegar. Canvas 2D con requestAnimationFrame,
 * sin re-render de React por cuadro (los props se leen de un ref). Al perder o recuperar la señal la nube se abre o se
 * junta de a poco, y siempre gira con el teléfono: abierta, más lento y con inercia (`src/lib/locateMotion.ts`). Con
 * "reducir movimiento" no tiembla ni gira animado y las formas cambian de una.
 */
export function LocateParticles(props: LocateParticlesProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const parts = makeParticles();
    const first = propsRef.current;
    const anim = {
      m: first.shape as number,
      g: first.greenness,
      angle: first.angle ?? 0,
      look: moodLook(first.mood),
      rot: initialRotation(first.heading),
      side: null as LocateSide | null,
      fade: first.fade ?? 0,
      /** De qué lado va el recorrido de puntos blancos (1: derecha, -1: izquierda). */
      arcSide: 1,
    };
    let last = performance.now();
    const t0 = last;
    let scale = 1;
    let raf = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      scale = (rect.width / SPACE) * dpr;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const p = propsRef.current;
      const dt = Math.min(64, now - last);
      last = now;
      const t = (now - t0) / 1000;
      const reduce = prefersReducedMotion();

      anim.m = reduce ? p.shape : approach(anim.m, p.shape, dt, 190);
      const live = p.angle !== null && p.liveAngle ? p.liveAngle() : null;
      const targetAngle = live ?? p.angle;
      // Lado y color con el mismo ángulo que se dibuja: antes salían del ángulo de React (atrasado) y la flecha podía
      // apuntar a la izquierda con "a tu derecha" y el fondo en lima (Mathi, 20/12).
      const shown = p.followArrow && targetAngle !== null ? shownArrow(targetAngle, anim.side) : null;
      const side = shown?.side ?? null;
      if (side !== anim.side) {
        anim.side = side;
        p.onSide?.(side);
      }
      anim.fade = reduce ? p.fade ?? 0 : approach(anim.fade, p.fade ?? 0, dt, 300);
      const green = (shown ? shown.green : p.greenness) * (1 - anim.fade);
      anim.g = reduce ? green : approach(anim.g, green, dt, 120);
      if (targetAngle !== null) {
        const delta = ((((targetAngle - anim.angle) % 360) + 540) % 360) - 180;
        // La del giroscopio ya viene filtrada: casi sin retraso, para que gire junto con el teléfono.
        // Siempre entre -180° y 180°: si la flecha pasa por atrás al otro lado, el recorrido de puntos blancos se rearma
        // por el lado más corto (Mathi, 22/12). Antes el ángulo se acumulaba y el arco seguía creciendo por el lado
        // viejo hasta dar casi la vuelta entera. La flecha no salta: girar 190° o -170° es lo mismo.
        anim.angle = normalizeSigned(reduce ? targetAngle : anim.angle + delta * (1 - Math.exp(-dt / (live !== null ? 60 : 180))));
      }
      // La nube se abre o se junta de a poco (antes cambiaba de un cuadro al otro) y gira con el teléfono en todos los
      // estados; abierta, más lento que la O concentrada (Mathi, 20/12).
      anim.look = stepLook(anim.look, moodLook(p.mood), dt, reduce);
      anim.rot = stepRotation(anim.rot, p.heading, dt, reduce);
      // Sostenida sin lecturas nuevas, la O se va abriendo hacia "Recuperando la señal…" a medida que pasa el tiempo.
      const look = anim.fade > 0.001 ? blendLook(anim.look, moodLook("reconnecting"), anim.fade) : anim.look;
      const loose = looseness(look.scatter);
      p.stageRef.current?.style.setProperty("--locate-g", anim.g.toFixed(3));

      const fg = mix(INK, ON_ACCENT, anim.g);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, SPACE, SPACE);
      const cx = SPACE / 2;
      const cy = SPACE / 2;
      const m = anim.m;
      const f01 = Math.max(0, Math.min(1, m));
      const f12 = Math.max(0, Math.min(1, m - 1));
      // Sostenida sin lecturas nuevas: tiembla un poco más (solo el dibujo; el lado y el color no).
      const shake = reduce ? 0 : anim.fade * (4 * Math.sin(t * 9.1) + 2.5 * Math.sin(t * 5.3 + 1));
      const angR = (normalizeSigned(anim.angle + shake) * Math.PI) / 180;
      const held = 1 - 0.55 * anim.fade;
      const ca = Math.cos(angR);
      const sa = Math.sin(angR);
      const amp = reduce ? 0 : look.amp;
      const scatter = look.scatter;
      const breath = reduce ? 0 : Math.sin(t * 1.4) * look.breath;
      const dotsAlpha = (1 - smooth(0.82, 1, f01)) * look.alpha;
      const dotColor = p.muted ? GRAY : fg;

      if (dotsAlpha > 0.01) {
        for (const q of parts) {
          const rot = q.a + particleRotation(anim.rot, loose, q.lag);
          const wob = reduce ? 0 : Math.sin(3 * q.a + t * 0.7) * 0.025 + Math.sin(5 * q.a - t * 0.45) * 0.015;
          const jit = amp * Math.sin(t * q.sp * 2 + q.ph);
          const rr = RING_R * (1 + breath + wob) + q.rj * scatter + jit;
          const rx = cx + Math.sin(rot) * rr;
          const ry = cy - Math.cos(rot) * rr;
          const lp = easeInOut(Math.max(0, Math.min(1, (f01 - q.delay) / 0.65)));
          const ax = cx + q.ax * ca - q.ay * sa;
          const ay = cy + q.ax * sa + q.ay * ca;
          // Titileo suave con señal, marcado con la señal débil: se mezclan según `flicker`.
          const twinkle = reduce
            ? 1
            : (0.75 + 0.25 * Math.sin(t * q.sp * 2.2 + q.ph)) * (1 - look.flicker) +
              (0.45 + 0.55 * Math.abs(Math.sin(t * q.sp * 3 + q.ph))) * look.flicker;
          ctx.fillStyle = rgba(dotColor, q.bright * twinkle * dotsAlpha);
          ctx.beginPath();
          ctx.arc(rx + (ax - rx) * lp, ry + (ay - ry) * lp, q.size * (1 - lp * 0.25), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const solid = smooth(0.72, 1, f01) * (1 - smooth(0.15, 0.5, f12)) * held;
      if (solid > 0.01) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = 9;
        ctx.strokeStyle = rgba(fg, (p.muted ? 0.12 : 0.2) * solid);
        ctx.beginPath();
        ctx.arc(cx, cy, RING_R, 0, Math.PI * 2);
        ctx.stroke();
        if (!p.muted) {
          // Punto fijo arriba (hacia dónde apuntar) y arco hasta la dirección actual.
          // Por el lado más corto: al pasar por atrás al otro lado se rearma de ese lado y muestra cuánto falta girar
          // (Mathi, 22/12). Con 10° de margen atrás, para que no parpadee con la flecha justo detrás.
          const deg = (angR * 180) / Math.PI;
          if (deg > 0 && deg < ARC_FLIP_DEG) anim.arcSide = 1;
          else if (deg < 0 && deg > -ARC_FLIP_DEG) anim.arcSide = -1;
          const arcDeg = anim.arcSide > 0 && deg < 0 ? deg + 360 : anim.arcSide < 0 && deg > 0 ? deg - 360 : deg;
          const top = -Math.PI / 2;
          const end = top + (arcDeg * Math.PI) / 180;
          ctx.strokeStyle = rgba(fg, 0.55 * solid);
          ctx.beginPath();
          if (arcDeg >= 0) ctx.arc(cx, cy, RING_R, top, end);
          else ctx.arc(cx, cy, RING_R, end, top);
          ctx.stroke();
          ctx.fillStyle = rgba(fg, solid);
          ctx.beginPath();
          ctx.arc(cx, cy - RING_R, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.arc(cx + Math.cos(end) * RING_R, cy + Math.sin(end) * RING_R, 7, 0, Math.PI * 2);
          ctx.fill();
        }
        const shrink = 1 - 0.55 * easeInOut(smooth(0, 0.5, f12));
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angR);
        ctx.scale(shrink, shrink);
        ctx.strokeStyle = rgba(p.muted ? GRAY : fg, solid);
        ctx.lineWidth = 24;
        ctx.beginPath();
        ctx.moveTo(0, 72);
        ctx.lineTo(0, -72);
        ctx.moveTo(-48, -30);
        ctx.lineTo(0, -76);
        ctx.lineTo(48, -30);
        ctx.stroke();
        ctx.restore();
      }

      const disc = smooth(0.25, 0.75, f12);
      if (disc > 0.01) {
        const bounce = reduce ? 1 : 1 + Math.sin(disc * Math.PI) * 0.08;
        ctx.fillStyle = rgba(fg, disc * held);
        ctx.beginPath();
        ctx.arc(cx, cy, 62 * disc * bounce, 0, Math.PI * 2);
        ctx.fill();
        const tick = reduce ? smooth(0.5, 0.6, f12) : smooth(0.6, 1, f12);
        if (tick > 0.01) {
          const l1 = Math.hypot(18, 19);
          const l2 = Math.hypot(36, 41);
          let rest = (l1 + l2) * tick;
          ctx.strokeStyle = rgba(ACCENT, 1);
          ctx.lineWidth = 13;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(cx - 26, cy + 2);
          const k1 = Math.min(1, rest / l1);
          ctx.lineTo(cx - 26 + 18 * k1, cy + 2 + 19 * k1);
          rest -= l1;
          if (rest > 0) {
            const k2 = Math.min(1, rest / l2);
            ctx.lineTo(cx - 8 + 36 * k2, cy + 21 - 41 * k2);
          }
          ctx.stroke();
        }
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className={props.className} />;
}
