/**
 * Lista de eventos de la home agrupada por día ("HOY Vie 11 dic", "MAÑANA Sáb 12 dic", "DOM 20 dic"), la vista guardada
 * (Afiches / Agenda / Mes), el texto social de cada evento ("Vale, Nico y 2 más" / "9 van") y los eventos que la
 * persona marcó "No me interesa". Lógica pura, sin React: tests en `eventDays.test.mjs`.
 */

export interface DayEvent {
  id: string;
  date: string;
}

export interface EventDay<T extends DayEvent> {
  /** "2026-12-11" (día del teléfono) o "nodate". */
  key: string;
  /** Etiqueta en lima: "Hoy", "Mañana" o "Dom 20". */
  label: string;
  /** En gris al lado: "Vie 11 dic" (hoy y mañana) o "dic". */
  detail: string;
  events: T[];
}

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Mismo criterio que `parseEventRealDate`: sin zona, la hora es de Montevideo (-03:00). */
export function parseEventDate(raw: string): Date {
  const trimmed = String(raw).trim().replace(" ", "T");
  const withOffset = trimmed.replace(/(?:Z|[+-]00(?::?00)?)$/i, "-03:00");
  return new Date(/[+-]\d{2}:?\d{2}$/.test(withOffset) ? withOffset : `${withOffset}-03:00`);
}

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Encabezado de un día: "Hoy" + "Vie 11 dic", "Mañana" + "Sáb 12 dic" o "Dom 20" + "dic". */
export function dayHeading(date: Date, now: Date): { label: string; detail: string } {
  const weekday = WEEKDAYS[date.getDay()];
  const month = MONTHS[date.getMonth()];
  const full = `${weekday} ${date.getDate()} ${month}`;
  const key = dayKey(date);
  if (key === dayKey(now)) return { label: "Hoy", detail: full };
  if (key === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return { label: "Mañana", detail: full };
  return { label: `${weekday} ${date.getDate()}`, detail: month };
}

/**
 * Agrupa por día del teléfono, en el orden en que vienen (el backend ya los manda por fecha). Los días sin eventos no
 * aparecen. Un evento sin fecha válida va a un grupo "Próximamente" al final.
 */
export function groupEventsByDay<T extends DayEvent>(events: readonly T[], now: Date): EventDay<T>[] {
  const groups = new Map<string, EventDay<T>>();
  let undated: EventDay<T> | null = null;

  for (const event of events) {
    const date = parseEventDate(event.date);
    if (Number.isNaN(date.getTime())) {
      undated ??= { key: "nodate", label: "Próximamente", detail: "", events: [] };
      undated.events.push(event);
      continue;
    }
    const key = dayKey(date);
    let group = groups.get(key);
    if (!group) {
      group = { key, ...dayHeading(date, now), events: [] };
      groups.set(key, group);
    }
    group.events.push(event);
  }

  const list = Array.from(groups.values());
  if (undated) list.push(undated);
  return list;
}

/** "23:00" en hora de Montevideo, como el resto de la app. */
export function eventTime(raw: string): string {
  const date = parseEventDate(raw);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Montevideo",
  }).format(date);
}

/** Punto de miles: 6355 → "6.355". */
export function formatCount(value: number): string {
  return Math.max(0, Math.round(value))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export interface SocialPerson {
  name: string;
}

export type SocialLine =
  | { kind: "friends"; names: string[]; more: number }
  | { kind: "count"; total: number }
  | null;

/**
 * Texto social de un evento. Con personas que seguís: "Vale, Nico y 2 más" (hasta 2 nombres; "más" cuenta al resto
 * de los que van). Sin ellas: "N van". Sin nadie, nada.
 */
export function socialLine(followed: readonly SocialPerson[] | null | undefined, goingCount: number): SocialLine {
  const people = (followed ?? []).filter((person) => person.name.trim());
  const total = Math.max(goingCount || 0, people.length);
  if (people.length > 0) {
    const names = people.slice(0, 2).map((person) => person.name.trim().split(/\s+/)[0]);
    return { kind: "friends", names, more: Math.max(0, total - names.length) };
  }
  if (total > 0) return { kind: "count", total };
  return null;
}

export type EventsView = "grid" | "list" | "calendar";
export const EVENTS_VIEW_KEY = "root.events.view";

/** Vista guardada; Afiches por defecto. */
export function parseEventsView(value: string | null | undefined): EventsView {
  return value === "list" || value === "calendar" || value === "grid" ? value : "grid";
}

/** Clave de "No me interesa" por cuenta (sin sesión no se guarda). */
export const hiddenEventsKey = (userId: string) => `root.events.hidden.${userId}`;
export const HIDDEN_EVENTS_MAX = 300;

export function parseHiddenEvents(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string").slice(-HIDDEN_EVENTS_MAX) : [];
  } catch {
    return [];
  }
}

/** Suma un id al final (los más viejos se caen pasado el tope). */
export function addHiddenEvent(list: readonly string[], id: string): string[] {
  return [...list.filter((item) => item !== id), id].slice(-HIDDEN_EVENTS_MAX);
}

/**
 * Suma a lo guardado en el teléfono lo que el backend tiene marcado para la cuenta (otros dispositivos). Los del
 * backend van al final, así los más viejos del teléfono son los primeros en caerse pasado el tope.
 */
export function mergeHiddenEvents(local: readonly string[], server: readonly string[]): string[] {
  const known = new Set(local);
  const added = server.filter((id) => typeof id === "string" && id && !known.has(id));
  return added.length === 0 ? [...local] : [...local, ...added].slice(-HIDDEN_EVENTS_MAX);
}

/** Saca un id ("Deshacer" después de "No me interesa"). */
export function removeHiddenEvent(list: readonly string[], id: string): string[] {
  return list.filter((item) => item !== id);
}

/**
 * Deslizar el primer destacado a la izquierda, estilo Tinder: se descarta si se lo llevó más de un tercio del ancho, o
 * si lo tiró rápido (≥ 0,5 px/ms) y ya se movió al menos 40 px. Hacia la derecha nunca se descarta.
 */
export const FEATURED_SWIPE = { distance: 0.34, velocity: 0.5, minFlick: 40 } as const;

export function featuredSwipeDismisses(dx: number, velocity: number, width: number): boolean {
  if (dx >= 0 || width <= 0) return false;
  return -dx >= width * FEATURED_SWIPE.distance || (velocity <= -FEATURED_SWIPE.velocity && -dx >= FEATURED_SWIPE.minFlick);
}

/** Cuánto se ve el sello "No me interesa" (0–1) mientras se arrastra. */
export function featuredSwipeProgress(dx: number, width: number): number {
  if (dx >= 0 || width <= 0) return 0;
  return Math.min(1, -dx / (width * FEATURED_SWIPE.distance));
}
