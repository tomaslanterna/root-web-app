/**
 * "Localizar" (dic 2026, rediseño estilo "Buscar" de Encontrar): qué fase muestra la pantalla de búsqueda, qué texto
 * va y cuándo vibra. Lógica pura, sin React ni Capacitor, para poder probarla con `node --test`
 * (`finderGuidance.test.mjs`). Las fases y los textos salen del diseño aprobado por Mathi
 * (`crew-finder/diseno/spec.md` en los archivos del proyecto).
 */

/** Lo que dibuja la pantalla: la O de puntos, la flecha o el check. */
export type LocatePhase =
  /** UWB todavía sin lecturas, recién abierta: la O respira. */
  | "connecting"
  /** UWB sin lecturas hace rato, o algo lo frena (Bluetooth, permiso): la O se desordena. */
  | "weak"
  /**
   * UWB ya midió en esta visita y se cortó hace más de `UWB_HOLD_MS`: la O un poco abierta y "Recuperando la señal…",
   * sin volver a "Conectando" ni al GPS (de cerca y bajo techo el GPS da cualquier cosa) hasta `UWB_RECONNECT_MS`.
   */
  | "reconnecting"
  /** UWB con distancia y sin dirección: la O gira con la brújula. */
  | "ranging"
  /** UWB con dirección: la flecha. */
  | "direction"
  /** UWB a 1,2 m o menos: el check. */
  | "here"
  /**
   * Flecha gris de GPS, nunca color ni check: sin UWB posible (Android, web, iPhone sin chip), o mientras UWB todavía
   * no conecta y el GPS sí sabe para qué lado (sigue intentando y pasa sola a la flecha exacta).
   */
  | "gpsOnly"
  /** El amigo no tiene root abierto: la O apagada y "Avisarle". */
  | "notLive";

export type LocateSide = "ahead" | "right" | "left" | "back";

/** "adelante" entra con el ángulo a 20° o menos y sale pasados los 25° (sin parpadeo en el borde). */
export const AHEAD_ENTER_DEG = 20;
export const AHEAD_EXIT_DEG = 25;
/** Desde acá es "atrás". */
export const BACK_DEG = 150;
/** El color de "adelante" entra entre estos dos ángulos (en línea recta con el ángulo, no de golpe). */
export const GREEN_FULL_DEG = 20;
export const GREEN_NONE_DEG = 40;
/** "Acá": 4 pies de Encontrar, en metros. Sale recién a 1,6 m. */
export const HERE_ENTER_M = 1.2;
export const HERE_EXIT_M = 1.6;
/** Sin ninguna lectura UWB durante este tiempo, "La señal es débil". */
export const WEAK_AFTER_MS = 6000;
/** Si se pierde la dirección, la flecha se queda este tiempo antes de volver a la O. */
export const DIRECTION_HOLD_MS = 2000;
/**
 * Sin lecturas UWB nuevas, la última distancia y la flecha se sostienen este tiempo: la flecha sigue girando con el
 * teléfono (giroscopio del nativo o brújula) y se va apagando. Antes, a los 2,5 s se volvía al GPS o a "Conectando",
 * y un corte de un segundo (alguien que pasa por el medio) se sentía como que se desconectó (Mathi, 18/12: "Apple
 * nunca se desconecta").
 */
export const UWB_HOLD_MS = 8000;
/** Después del sostén, "Recuperando la señal…" hasta acá. Recién entonces vuelve el GPS. */
export const UWB_RECONNECT_MS = 30_000;
/** Igual que `UWB_FRESH_MS` de crewFinder.ts: hasta acá la lectura cuenta como nueva y no se apaga nada. */
const UWB_FRESH_MS = 2500;
/**
 * Alcance de UWB (10–30 m). Si el GPS dice que están más lejos que esto aun restándole el error, manda el GPS aunque
 * UWB haya medido hace un momento (se alejaron de verdad); en los textos, más cerca "pasa a la flecha exacta".
 */
export const UWB_RANGE_M = 30;
/** En la ficha, "Localizar" pasa a ser el botón principal desde esta distancia. */
export const LOCATE_NEAR_M = 60;
/** Los textos de estado no cambian más seguido que esto (salvo al pasar a la flecha o al check). */
export const COPY_MIN_MS = 2000;

/** Lo mismo que `FinderReading` de crewFinder.ts (copiado para que este archivo se pruebe solo). */
export interface LocateReading {
  mode: "uwb" | "gps" | "none";
  distance: number | null;
  angle: number | null;
  uncertainty: number | null;
}

export interface LocateInput {
  reading: LocateReading;
  /** Este teléfono puede usar UWB (plugin, chip y permiso de dispositivos cercanos). */
  uwbCapable: boolean;
  /** El amigo tiene la pantalla abierta (o una lectura UWB fresca lo prueba). */
  friendLive: boolean;
  /** Algo concreto frena UWB (Bluetooth apagado, iOS pausó la sesión…): directo a "La señal es débil". */
  uwbBlocked: boolean;
  /** Cuánto hace que se abrió Localizar. */
  openForMs: number;
  /** El GPS no puede dar dirección (más cerca que el doble del error). */
  gpsNoDirection: boolean;
  /**
   * Última dirección UWB conocida, para no volver a la O por un cuadro sin ángulo. `bearing`: la misma dirección en el
   * mundo (brújula + ángulo), así la flecha sostenida sigue girando con el teléfono.
   */
  heldAngle: { angle: number; at: number; bearing?: number | null } | null;
  /** La última lectura UWB de esta visita (distancia y cuándo llegó), para sostenerla si se corta la señal. */
  lastUwb?: { distance: number; at: number } | null;
  /** Brújula (grados), para girar la flecha sostenida. */
  heading?: number | null;
  nowMs: number;
  previous: LocatePhase | null;
}

export interface LocateState {
  phase: LocatePhase;
  /** Grados (0 = arriba, sentido horario) para la flecha; null: sin flecha (la O). */
  angle: number | null;
  /**
   * Se está mostrando la última lectura UWB sin lecturas nuevas: `fade` va de 0 (recién cortada) a 1 (se termina el
   * sostén, o "Recuperando la señal…") y `distance` es la última distancia UWB.
   */
  held?: { fade: number; distance: number };
}

/** El GPS dice que están lejos para UWB aunque se le reste el error: ahí manda el GPS aunque UWB haya medido. */
export function gpsClearlyFar(reading: LocateReading): boolean {
  return reading.mode === "gps" && reading.distance !== null && reading.distance - (reading.uncertainty ?? 0) > UWB_RANGE_M;
}

/** La dirección sostenida, girada con la brújula si se sabe hacia dónde quedaba en el mundo. */
function heldAngleNow(held: { angle: number; bearing?: number | null }, heading: number | null | undefined): number {
  if (typeof held.bearing === "number" && typeof heading === "number" && Number.isFinite(heading)) {
    return normalizeSigned(held.bearing - heading);
  }
  return held.angle;
}

/**
 * Qué fase va, con histéresis en "Acá", la flecha sostenida unos segundos si se pierde la dirección y la última
 * lectura UWB sostenida si se corta la señal (`UWB_HOLD_MS`, después "Recuperando la señal…").
 */
export function locateState(input: LocateInput): LocateState {
  const { reading, previous } = input;
  if (reading.mode === "uwb" && reading.distance !== null) {
    const hereLimit = previous === "here" ? HERE_EXIT_M : HERE_ENTER_M;
    if (reading.distance <= hereLimit) return { phase: "here", angle: null };
    if (reading.angle !== null) return { phase: "direction", angle: reading.angle };
    const held = input.heldAngle;
    if (held && input.nowMs - held.at <= DIRECTION_HOLD_MS) return { phase: "direction", angle: heldAngleNow(held, input.heading) };
    return { phase: "ranging", angle: null };
  }
  // UWB ya midió y se cortó: se sostiene lo último en vez de caer al GPS (de cerca y bajo techo da cualquier cosa),
  // salvo que el GPS diga que se alejaron de verdad.
  const last = input.lastUwb;
  if (last && !gpsClearlyFar(reading)) {
    const since = input.nowMs - last.at;
    if (since <= UWB_HOLD_MS) {
      const held = { fade: Math.max(0, Math.min(1, (since - UWB_FRESH_MS) / (UWB_HOLD_MS - UWB_FRESH_MS))), distance: last.distance };
      if (previous === "here" && last.distance <= HERE_EXIT_M) return { phase: "here", angle: null, held };
      // La flecha sigue solo si la dirección valía cuando se cortó.
      const dir = input.heldAngle;
      if (dir && last.at - dir.at <= DIRECTION_HOLD_MS) return { phase: "direction", angle: heldAngleNow(dir, input.heading), held };
      return { phase: "ranging", angle: null, held };
    }
    if (since <= UWB_RECONNECT_MS && input.friendLive) return { phase: "reconnecting", angle: null, held: { fade: 1, distance: last.distance } };
  }
  if (!input.friendLive) return { phase: "notLive", angle: null };
  if (!input.uwbCapable) return { phase: "gpsOnly", angle: input.gpsNoDirection ? null : reading.angle };
  // UWB todavía sin lecturas: si el GPS sabe para qué lado está (a cualquier distancia), la flecha gris de GPS mientras
  // sigue intentando; con la primera lectura pasa sola a la flecha exacta (Mathi, 22/12). Sin dirección por GPS (más
  // cerca que el doble del error), la O: una flecha de GPS ahí mentiría.
  if (reading.mode === "gps" && reading.distance !== null && !input.gpsNoDirection && reading.angle !== null) {
    return { phase: "gpsOnly", angle: reading.angle };
  }
  if (input.uwbBlocked || input.openForMs >= WEAK_AFTER_MS) return { phase: "weak", angle: null };
  return { phase: "connecting", angle: null };
}

/** De qué lado está, con histéresis en "adelante". */
export function sideFor(angle: number, previous: LocateSide | null): LocateSide {
  const a = Math.abs(normalizeSigned(angle));
  const aheadLimit = previous === "ahead" ? AHEAD_EXIT_DEG : AHEAD_ENTER_DEG;
  if (a <= aheadLimit) return "ahead";
  if (a >= BACK_DEG) return "back";
  return normalizeSigned(angle) > 0 ? "right" : "left";
}

/** Cuánto del color de "adelante" (0 a 1) según el ángulo. */
export function greenness(phase: LocatePhase, angle: number | null): number {
  if (phase === "here") return 1;
  if (phase !== "direction" || angle === null) return 0;
  const a = Math.abs(normalizeSigned(angle));
  const t = Math.max(0, Math.min(1, (a - GREEN_FULL_DEG) / (GREEN_NONE_DEG - GREEN_FULL_DEG)));
  return 1 - t * t * (3 - 2 * t);
}

/**
 * Lado y color de la flecha tal como se dibuja. El dibujo lo calcula en cada cuadro con el mismo ángulo que pinta (el
 * del giroscopio, que React recibe con atraso), así "a tu izquierda", el lima y la vibración cambian junto con la
 * flecha (Mathi, 20/12: la flecha ya apuntaba a la izquierda y seguía "a tu derecha", con el fondo en lima).
 */
export function shownArrow(angle: number, previous: LocateSide | null): { side: LocateSide; green: number } {
  return { side: sideFor(angle, previous), green: greenness("direction", angle) };
}

/** -180 a 180. */
export function normalizeSigned(deg: number): number {
  const d = ((deg % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
}

/** "37 m", "3,4 m"; con `approx`, "~37 m". */
export function formatLocateDistance(meters: number, approx = false): string {
  const value = meters >= 10 ? `${Math.round(meters)} m` : `${(Math.round(meters * 10) / 10).toFixed(1).replace(".", ",")} m`;
  return approx ? `~${value}` : value;
}

export const SIDE_TEXT: Record<LocateSide, string> = {
  ahead: "adelante",
  right: "a tu derecha",
  left: "a tu izquierda",
  back: "atrás",
};

export interface LocateCopyInput {
  phase: LocatePhase;
  name: string;
  reading: LocateReading;
  side: LocateSide | null;
  uwbCapable: boolean;
  /** Texto de `uwbBlocker` cuando algo frena UWB. */
  blocker: string | null;
  /** `convergenceHint` (luz, mover de lado a lado). */
  hint: string | null;
  trend: "closer" | "farther" | "steady" | null;
  vertical: "above" | "below" | null;
  /** Sin brújula: el GPS no puede dar dirección. */
  noCompass: boolean;
  /** Falta la ubicación de alguno de los dos o todavía es imprecisa. */
  calculating: boolean;
  /** "hace 6 min" de su última ubicación. */
  ago: string | null;
  /** En "Recuperando la señal…": si se había cortado con la flecha (no solo con la distancia). */
  hadArrow?: boolean;
}

export interface LocateCopy {
  /** El número grande. null: no va (en "Acá"). */
  distance: string | null;
  /** La indicación grande ("adelante", "Acá"). */
  indication: string | null;
  /** Primera línea del estado, en negrita. */
  lead: string | null;
  /** Las demás líneas, en gris. */
  lines: string[];
}

/** Los textos de cada fase. */
export function locateCopy(c: LocateCopyInput): LocateCopy {
  const { reading } = c;
  const gpsDistance = (): string | null => {
    if (reading.distance === null) return null;
    if (reading.mode === "gps" && reading.uncertainty !== null && reading.distance <= reading.uncertainty) {
      return `< ${formatLocateDistance(reading.uncertainty)}`;
    }
    return formatLocateDistance(reading.distance, reading.mode !== "uwb");
  };
  const exact = reading.distance === null ? null : formatLocateDistance(reading.distance);
  switch (c.phase) {
    case "connecting":
      return { distance: gpsDistance(), indication: null, lead: `Conectando con ${c.name}…`, lines: ["Dejá root abierto hasta que aparezca la flecha."] };
    case "weak":
      return c.blocker
        ? { distance: gpsDistance(), indication: null, lead: "Todavía sin ubicación exacta", lines: [c.blocker] }
        : {
            distance: gpsDistance(),
            indication: null,
            lead: "Dentro del alcance",
            lines: ["La señal es débil.", "Levanten los dos el teléfono o probá en otro lugar."],
          };
    case "ranging": {
      const move =
        c.hint ??
        (c.trend === "closer" ? "Más cerca: seguí así." : c.trend === "farther" ? "Te estás alejando: probá para otro lado." : "Movete en otro sentido.");
      return { distance: exact, indication: null, lead: "Dentro del alcance", lines: [move, ...verticalLine(c.vertical)] };
    }
    case "direction":
      return { distance: exact, indication: SIDE_TEXT[c.side ?? "ahead"], lead: null, lines: verticalLine(c.vertical) };
    case "here":
      return { distance: null, indication: "Acá", lead: null, lines: [] };
    case "reconnecting":
      return {
        distance: reading.distance === null ? null : formatLocateDistance(reading.distance, true),
        indication: null,
        lead: "Recuperando la señal…",
        lines: [c.hadArrow ? "Seguí apuntando para donde estaba." : "Quedate por donde estabas: suele volver sola."],
      };
    case "gpsOnly": {
      if (c.calculating) return { distance: gpsDistance(), indication: null, lead: "Estamos calculando la ubicación…", lines: ["Puede demorar un momento."] };
      const precision = reading.uncertainty !== null ? `Por GPS, ±${Math.round(reading.uncertainty)} m.` : "Por GPS.";
      if (c.noCompass) return { distance: gpsDistance(), indication: null, lead: "Sin brújula no sabemos para qué lado", lines: [`${precision} Guiate por la distancia.`] };
      if (reading.angle === null) {
        return { distance: gpsDistance(), indication: null, lead: "Muy cerca", lines: [`${precision} El GPS ya no sabe para qué lado: levantá el teléfono y mirá alrededor.`] };
      }
      if (!c.uwbCapable) return { distance: gpsDistance(), indication: null, lead: "Dirección aproximada", lines: [`${precision} Acercate y mirá alrededor.`] };
      // Con UWB: la flecha de GPS mientras sigue intentando la exacta (o lo que la frena, como el Bluetooth apagado).
      const exact =
        c.blocker ??
        (reading.distance !== null && reading.distance > UWB_RANGE_M ? "Más cerca pasa sola a la flecha exacta." : "Buscando la flecha exacta…");
      return { distance: gpsDistance(), indication: null, lead: "Dirección aproximada", lines: [precision, exact] };
    }
    case "notLive":
      return {
        distance: gpsDistance(),
        indication: null,
        lead: `${c.name} no tiene root abierto`,
        lines: [...(c.ago ? [c.ago.startsWith("hace") ? `Su ubicación es de ${c.ago}.` : "Su ubicación es de recién."] : []), "Avisale para que lo abra."],
      };
  }
}

function verticalLine(vertical: "above" | "below" | null): string[] {
  if (vertical === "above") return ["Está más arriba que vos: buscá un piso o una tarima."];
  if (vertical === "below") return ["Está más abajo que vos."];
  return [];
}

/** `vertical` de UWB ("above", "below", "same"…) a lo que se muestra. */
export function verticalFor(vertical: string | undefined | null): "above" | "below" | null {
  return vertical === "above" ? "above" : vertical === "below" ? "below" : null;
}

/**
 * Si el texto de estado puede cambiar ya: como mucho cada `COPY_MIN_MS`, salvo al cambiar de fase hacia la flecha, el
 * check o "adelante" (eso se tiene que ver en el momento).
 */
export function canSwapCopy(input: { lastSwapAt: number | null; nowMs: number; fromPhase: LocatePhase | null; toPhase: LocatePhase }): boolean {
  if (input.lastSwapAt === null || input.fromPhase === null) return true;
  if (input.fromPhase !== input.toPhase && (input.toPhase === "direction" || input.toPhase === "here")) return true;
  if (input.fromPhase === "direction" && input.toPhase === "direction") return true;
  return input.nowMs - input.lastSwapAt >= COPY_MIN_MS;
}

export type LocateHaptic = "selection" | "medium" | "success";

/** Cuándo vibra: tic al cambiar de lado, impacto al quedar adelante, éxito al llegar. */
export function hapticFor(
  prev: { phase: LocatePhase; side: LocateSide | null } | null,
  next: { phase: LocatePhase; side: LocateSide | null },
): LocateHaptic | null {
  if (!prev) return null;
  if (next.phase === "here") return prev.phase === "here" ? null : "success";
  if (next.phase !== "direction") return null;
  if (prev.phase !== "direction") return next.side === "ahead" ? "medium" : "selection";
  if (prev.side === next.side) return null;
  return next.side === "ahead" ? "medium" : "selection";
}

/** Link para "Cómo llegar" a pie: Apple Maps en iPhone, Google Maps en lo demás. */
export function directionsUrl(lat: number, lng: number, platform: "ios" | "other"): string {
  const point = `${lat.toFixed(6)},${lng.toFixed(6)}`;
  return platform === "ios"
    ? `https://maps.apple.com/?daddr=${point}&dirflg=w`
    : `https://www.google.com/maps/dir/?api=1&destination=${point}&travelmode=walking`;
}
