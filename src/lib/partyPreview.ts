import { parseEventDate } from "@/lib/eventDays";
import { EVENT_DEFAULT_DURATION_MS } from "@/lib/eventEnd";
import { VENUE_GRACE_MS } from "@/lib/venuePresence";

/**
 * La fiesta de hoy mientras live-status no respondió (al abrir la app espera primero una lectura del GPS, que adentro de
 * un boliche tarda varios segundos). Con esto el banner sale junto con el resto de la home, sin otro pedido al backend:
 *
 *  1. lo último que respondió live-status en este teléfono para esta cuenta (`savePartyPreview`), con sus pasos;
 *  2. si nunca respondió hoy, la fiesta de hoy con "voy" del listado que la home ya pide (`goingEventToday`).
 *
 * Es solo para mostrar: no toca `liveEvent`, el conteo de pasos, la llegada ni la Live Activity. El banner dice "En vivo"
 * con esto solo si el backend te confirmó en el lugar hace 15 min o menos (`confirmedRecently`, el mismo período de gracia
 * que usa la app abierta); si no, queda cargando hasta que responda live-status.
 */

/** Lo que el banner necesita de la fiesta. */
export interface PreviewEvent {
  id: string;
  slug?: string | null;
  title: string;
  date: string;
  endDate?: string | null;
  bannerUrl?: string;
  cinematicBannerUrl?: string;
}

export interface PartyPreview {
  userId: string;
  event: PreviewEvent;
  /** Última vez (ms epoch) que el backend te confirmó en el lugar; null si no habías llegado o ya te habías ido. */
  confirmedAt: number | null;
  /** Los pasos que mostraba el banner, si la última vez estabas ahí; si no, null. */
  steps: number | null;
}

const PREVIEW_KEY = "root.dance.party";
/** Las que empiezan después de medianoche entran 4 h antes, igual que `GetTodayGoingEvent` del backend. */
const UPCOMING_MS = 4 * 60 * 60 * 1000;
/** Uruguay y Argentina: la hora guardada en la DB es la local, sin importar la zona que diga el texto. */
const LOCAL_OFFSET_MS = -3 * 60 * 60 * 1000;

function eventWindow(event: Pick<PreviewEvent, "date" | "endDate">): { start: number; end: number } {
  const start = parseEventDate(event.date).getTime();
  const end = event.endDate ? parseEventDate(event.endDate).getTime() : NaN;
  return { start, end: end > start ? end : start + EVENT_DEFAULT_DURATION_MS };
}

/** Lo guardado, si es de esta cuenta y la fiesta no terminó. */
export function usablePreview(saved: unknown, input: { userId: string; now: number }): PartyPreview | null {
  if (!saved || typeof saved !== "object") return null;
  const { userId, event, steps, confirmedAt } = saved as Partial<PartyPreview>;
  if (!userId || userId !== input.userId) return null;
  if (!event || typeof event.id !== "string" || typeof event.title !== "string" || typeof event.date !== "string") return null;
  if (!(input.now <= eventWindow(event).end)) return null;
  const confirmed = typeof confirmedAt === "number" && Number.isFinite(confirmedAt) ? confirmedAt : null;
  const count = typeof steps === "number" && Number.isFinite(steps) ? Math.max(0, steps) : 0;
  return { userId, event, confirmedAt: confirmed, steps: confirmed == null ? null : count };
}

/** true si se puede mostrar "En vivo" sin esperar: te confirmaron en el lugar hace 15 min o menos (y no "en el futuro"). */
export function confirmedRecently(preview: Pick<PartyPreview, "confirmedAt"> | null, now: number): boolean {
  if (preview?.confirmedAt == null) return false;
  const age = now - preview.confirmedAt;
  return age >= -60_000 && age <= VENUE_GRACE_MS;
}

/** Los pasos a mostrar ya verificado: nunca menos que los que se veían al abrir, si son de esta misma fiesta. */
export function stepsNotBelow(steps: number, preview: PartyPreview | null, eventId: string): number {
  return preview?.event.id === eventId ? Math.max(steps, preview.steps ?? 0) : steps;
}

/** La fiesta de hoy con "voy" del listado, elegida como el backend: la primera por hora que no terminó. */
export function goingEventToday<T extends PreviewEvent & { userRsvp?: string | null }>(events: readonly T[], now: number): T | null {
  const today = new Date(now + LOCAL_OFFSET_MS).toISOString().slice(0, 10);
  let first: { event: T; start: number } | null = null;
  for (const event of events) {
    if (event.userRsvp !== "going") continue;
    const { start, end } = eventWindow(event);
    if (!(now <= end)) continue;
    if (event.date.slice(0, 10) !== today && now < start - UPCOMING_MS) continue;
    if (!first || start < first.start) first = { event, start };
  }
  return first?.event ?? null;
}

export function loadPartyPreview(userId: string, now: number = Date.now()): PartyPreview | null {
  try {
    return usablePreview(JSON.parse(window.localStorage.getItem(PREVIEW_KEY) ?? "null"), { userId, now });
  } catch {
    return null;
  }
}

export function savePartyPreview(preview: PartyPreview | null): void {
  try {
    if (preview) window.localStorage.setItem(PREVIEW_KEY, JSON.stringify(preview));
    else window.localStorage.removeItem(PREVIEW_KEY);
  } catch {
    // Sin espacio o modo privado: el banner sale cuando responde live-status, como antes.
  }
}
