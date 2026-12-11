/*
 * Física de la pila de eventos estilo Wallet (WalletEventStack): la posición es un número continuo (2.4 = entre el
 * evento 2 y el 3), así la tarjeta sigue al dedo 1:1 y al soltar va con un spring al evento más cercano a donde la
 * llevaría la inercia. Lógica pura, sin React (tests en walletStack.test.mjs).
 */

/** Px de dedo por evento: lo mismo que se mueve la tarjeta de atrás hasta adelante, así el arrastre es 1:1. */
export const STACK_SPACING_PX = 46;

/** Pasada una punta la pila se resiste como en iOS: cuanto más se tira, menos avanza (nunca más de ~0,6 eventos). */
export function rubberBand(overshoot: number): number {
  if (overshoot <= 0) return 0;
  const limit = 0.6;
  return limit * (1 - 1 / (1 + overshoot * 0.55 / limit));
}

/** Posición mientras se arrastra: la cruda (inicio + dedo) con resistencia fuera de [0, count-1]. */
export function dragPosition(raw: number, count: number): number {
  const max = Math.max(0, count - 1);
  if (raw < 0) return -rubberBand(-raw);
  if (raw > max) return max + rubberBand(raw - max);
  return raw;
}

/**
 * Evento donde termina al soltar: la posición proyectada con la velocidad (eventos por segundo), redondeada y dentro
 * de la lista. Un gesto rápido corto avanza al menos uno en su sentido.
 */
export function releaseTarget(position: number, velocity: number, count: number): number {
  const max = Math.max(0, count - 1);
  const projected = position + velocity * 0.22;
  let target = Math.round(projected);
  const nearest = Math.round(position);
  if (target === nearest && Math.abs(velocity) > 2.5) target = nearest + Math.sign(velocity);
  return Math.min(max, Math.max(0, target));
}

export interface SpringState {
  position: number;
  velocity: number;
}

/** Un paso del spring (algo de rebote, como las hojas de iOS). dt en segundos. */
export function springStep(state: SpringState, target: number, dt: number): SpringState {
  const stiffness = 320;
  const damping = 30;
  // Sub-pasos para que un frame largo (60 → 20 fps) no lo vuelva inestable.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  let { position, velocity } = state;
  for (let i = 0; i < steps; i++) {
    const accel = -stiffness * (position - target) - damping * velocity;
    velocity += accel * h;
    position += velocity * h;
  }
  return { position, velocity };
}

export function springSettled(state: SpringState, target: number): boolean {
  return Math.abs(state.position - target) < 0.002 && Math.abs(state.velocity) < 0.02;
}

export interface CardLayout {
  y: number;
  scale: number;
  opacity: number;
  /** 0 = como la de adelante, 1 = oscurecida como las de atrás. */
  dim: number;
  /** Opacidad del título y la fecha: la tercera tarjeta muestra solo el borde, no texto cortado. */
  content: number;
  zIndex: number;
}

/**
 * Dónde va cada tarjeta según su distancia d a la posición (d = índice - posición). d=0 adelante arriba, d=1 asoma
 * 46px abajo, d=2 asoma un poco más abajo y tenue; las que ya pasaron (d<0) suben y se desvanecen.
 */
export function cardLayout(d: number): CardLayout {
  if (d <= 0) {
    const k = Math.min(1, -d);
    return { y: d * 40, scale: 1 - k * 0.06, opacity: Math.max(0, 1 - k * 1.4), dim: 0, content: 1, zIndex: 30 };
  }
  const y = d <= 1 ? d * STACK_SPACING_PX : STACK_SPACING_PX + (d - 1) * 34;
  const opacity = d <= 1 ? 1 : Math.max(0, 1 - (d - 1) * 0.45);
  return {
    y,
    scale: 1 - Math.min(d, 2) * 0.03,
    opacity,
    dim: Math.min(1, d),
    content: d <= 1 ? 1 : Math.max(0, 2 - d),
    zIndex: Math.round(20 - d * 5),
  };
}
