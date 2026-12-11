/**
 * De qué país se muestran los eventos. Solo hay Uruguay y Argentina.
 *
 * En Automático manda dónde está el teléfono (o, sin permiso de ubicación, desde qué país se conecta). Si está en otro
 * país se pregunta una sola vez con una hoja y queda guardado. En Configuración se puede fijar uno a mano.
 *
 * Un link con país (/events?pais=ar) manda solo mientras la app está abierta: no se guarda (setLinkCountry).
 *
 * Todo se guarda en el teléfono: al abrir se usa el último país conocido, así la lista no espera a la ubicación.
 * Acá está la lógica y el store; la detección la hace useEventCountrySync (src/hooks/useEventCountry.ts).
 */

export type EventCountry = "UY" | "AR";
export type EventCountryPreference = "auto" | EventCountry;
/** "other": está en un país donde todavía no hay eventos. */
export type DetectedCountry = EventCountry | "other";

export const EVENT_COUNTRIES: readonly { code: EventCountry; name: string; flag: string }[] = [
  { code: "UY", name: "Uruguay", flag: "🇺🇾" },
  { code: "AR", name: "Argentina", flag: "🇦🇷" },
];

export const DEFAULT_EVENT_COUNTRY: EventCountry = "UY";
export const EVENT_COUNTRY_KEY = "root.events.country";

export interface SavedEventCountry {
  preference: EventCountryPreference;
  /** Lo que eligió en la hoja estando en otro país. */
  choice: EventCountry | null;
  /** Último país que se mostró: es lo que se usa al abrir, antes de detectar. */
  last: EventCountry | null;
}

export interface EventCountryState extends SavedEventCountry {
  /** null: primera vez que se abre y todavía no se sabe (dura lo que tarda la detección). */
  country: EventCountry | null;
  /** Hay que preguntar con la hoja. */
  needsChoice: boolean;
  /** País puesto por un link y distinto del propio: se ve en la pantalla y se puede sacar. */
  linkCountry: EventCountry | null;
}

const EMPTY: SavedEventCountry = { preference: "auto", choice: null, last: null };

export function isEventCountry(value: unknown): value is EventCountry {
  return value === "UY" || value === "AR";
}

export function eventCountryName(country: EventCountry): string {
  return EVENT_COUNTRIES.find((item) => item.code === country)?.name ?? country;
}

/** Código ISO del país de la conexión → lo que nos importa. null si no vino. */
export function detectedFromIso(code: unknown): DetectedCountry | null {
  if (typeof code !== "string" || !/^[a-z]{2}$/i.test(code)) return null;
  const upper = code.toUpperCase();
  return isEventCountry(upper) ? upper : "other";
}

/** `detected` es null si no se pudo saber; `checked`, si ya se intentó. */
export function resolveEventCountry(
  saved: SavedEventCountry,
  detected: DetectedCountry | null,
  checked: boolean,
): Pick<EventCountryState, "country" | "needsChoice"> {
  if (saved.preference !== "auto") return { country: saved.preference, needsChoice: false };
  if (isEventCountry(detected)) return { country: detected, needsChoice: false };
  if (!checked) return { country: saved.last ?? saved.choice, needsChoice: false };
  if (detected === "other") {
    if (saved.choice) return { country: saved.choice, needsChoice: false };
    return { country: saved.last ?? DEFAULT_EVENT_COUNTRY, needsChoice: true };
  }
  // No se pudo saber (por ejemplo, sin red): sigue el último. Solo se pregunta si nunca hubo uno.
  const known = saved.last ?? saved.choice;
  return { country: known ?? DEFAULT_EVENT_COUNTRY, needsChoice: !known };
}

export function parseSavedEventCountry(raw: string | null): SavedEventCountry {
  if (!raw) return EMPTY;
  try {
    const value = JSON.parse(raw) as Partial<Record<keyof SavedEventCountry, unknown>> | null;
    return {
      preference: isEventCountry(value?.preference) ? value.preference : "auto",
      choice: isEventCountry(value?.choice) ? value.choice : null,
      last: isEventCountry(value?.last) ? value.last : null,
    };
  } catch {
    return EMPTY;
  }
}

// --- Store: lo leen todas las pantallas que piden eventos. ---

/** Lo que se ve en el servidor y al hidratar: todavía no se sabe. */
export const UNKNOWN_EVENT_COUNTRY: EventCountryState = { ...EMPTY, country: null, needsChoice: false, linkCountry: null };

let state: EventCountryState = UNKNOWN_EVENT_COUNTRY;
let loaded = false;
let detected: DetectedCountry | null = null;
let checked = false;
let requestedByLink: EventCountry | null = null;
const listeners = new Set<() => void>();

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  let saved = EMPTY;
  try {
    saved = parseSavedEventCountry(localStorage.getItem(EVENT_COUNTRY_KEY));
  } catch {
    // Sin almacenamiento: se detecta en cada visita.
  }
  state = withLink(saved, resolveEventCountry(saved, detected, checked));
}

/** El país de un link va por encima del propio, y con él no hace falta preguntar. */
function withLink(
  saved: SavedEventCountry,
  own: Pick<EventCountryState, "country" | "needsChoice">,
): EventCountryState {
  if (!requestedByLink) return { ...saved, ...own, linkCountry: null };
  const differs = requestedByLink !== own.country;
  return { ...saved, country: requestedByLink, needsChoice: false, linkCountry: differs ? requestedByLink : null };
}

function update(changes: Partial<SavedEventCountry>) {
  ensureLoaded();
  const saved: SavedEventCountry = {
    preference: changes.preference ?? state.preference,
    choice: changes.choice ?? state.choice,
    last: state.last,
  };
  const resolved = resolveEventCountry(saved, detected, checked);
  // El que se muestra por defecto mientras se pregunta no cuenta como conocido.
  if (resolved.country && !resolved.needsChoice) saved.last = resolved.country;
  const next = withLink(saved, resolved);
  if ((Object.keys(next) as (keyof EventCountryState)[]).every((key) => next[key] === state[key])) return;
  state = next;
  try {
    localStorage.setItem(EVENT_COUNTRY_KEY, JSON.stringify(saved));
  } catch {
    // Sin almacenamiento: vale por esta visita.
  }
  listeners.forEach((listener) => listener());
}

export function getEventCountryState(): EventCountryState {
  ensureLoaded();
  return state;
}

export function subscribeEventCountry(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Resultado de detectar. Si no se pudo (null), queda lo último que se sabía. */
export function setDetectedCountry(value: DetectedCountry | null) {
  checked = true;
  detected = value ?? detected;
  update({});
}

/** País de un link, hasta cerrar la app. null: vuelve el propio. */
export function setLinkCountry(country: EventCountry | null) {
  requestedByLink = country;
  update({});
}

/** Respuesta de la hoja. */
export function chooseEventCountry(country: EventCountry) {
  requestedByLink = null;
  update({ choice: country });
}

/** Configuración → "País de los eventos". */
export function setEventCountryPreference(preference: EventCountryPreference) {
  requestedByLink = null;
  update({ preference });
}
