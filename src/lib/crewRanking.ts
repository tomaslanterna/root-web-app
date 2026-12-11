/**
 * Lógica pura del ranking de pasos de una crew (pantalla /crews/[id]): orden, formato de números y fechas,
 * evento elegido por defecto y noches con pasos. Sin React ni imports, para testearla con node (crewRanking.test.mjs).
 */

export interface CrewRankingEntry {
  userId: string;
  name: string;
  username: string;
  avatarUrl?: string;
  role?: string;
  steps: number;
}

export interface CrewRankingEvent {
  id: string;
  /** Inicio del evento ya interpretado (ver parseEventRealDate). Inválido = sin fecha. */
  start: Date;
  /** Pasos de la crew en ese evento, si el backend los manda (GET /v1/crews/{id}/events). */
  crewSteps?: number;
}

/** Miles con punto, siempre (14.210 y también 6.355: Intl en es-* no agrupa los de 4 cifras en todos los motores). */
export function formatSteps(value: number): string {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Nombre que se muestra en el ranking: el usuario, o el primer nombre si no tiene. */
export function rankingName(entry: Pick<CrewRankingEntry, "username" | "name">): string {
  return entry.username || (entry.name || "").trim().split(/\s+/)[0] || "";
}

/** Más pasos primero; empate, alfabético. Los de 0 pasos quedan al final (también alfabéticos). */
export function sortRanking<T extends CrewRankingEntry>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => {
    const diff = (Number(b.steps) || 0) - (Number(a.steps) || 0);
    if (diff !== 0) return diff;
    return rankingName(a).localeCompare(rankingName(b), "es", { sensitivity: "base" });
  });
}

export function totalSteps(entries: readonly CrewRankingEntry[]): number {
  return entries.reduce((sum, e) => sum + (Number(e.steps) || 0), 0);
}

function hasDate(ev: CrewRankingEvent) {
  return !Number.isNaN(ev.start.getTime());
}

export function isUpcoming(ev: CrewRankingEvent, now: number): boolean {
  return hasDate(ev) && ev.start.getTime() > now;
}

/** El último evento finalizado; si no hay ninguno, el próximo más cercano; si no, el primero de la lista. */
export function pickDefaultEventId(events: readonly CrewRankingEvent[], now: number): string {
  const dated = events.filter(hasDate);
  const past = dated.filter((ev) => ev.start.getTime() <= now).sort((a, b) => b.start.getTime() - a.start.getTime());
  if (past.length > 0) return past[0].id;
  const next = dated.filter((ev) => ev.start.getTime() > now).sort((a, b) => a.start.getTime() - b.start.getTime());
  if (next.length > 0) return next[0].id;
  return events[0]?.id ?? "";
}

/** Noches con la crew: eventos ya empezados en los que la crew sumó pasos. */
export function countNightsWithSteps(events: readonly CrewRankingEvent[], now: number): number {
  return events.filter((ev) => hasDate(ev) && ev.start.getTime() <= now && (Number(ev.crewSteps) || 0) > 0).length;
}

function parts(date: Date, timeZone: string, options: Intl.DateTimeFormatOptions) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("es-AR", { ...options, timeZone }).formatToParts(date)) out[p.type] = p.value;
  return out;
}

const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "Vie 13 nov". */
export function formatShortEventDate(date: Date, timeZone = "America/Montevideo"): string {
  if (Number.isNaN(date.getTime())) return "";
  const p = parts(date, timeZone, { weekday: "short", day: "numeric", month: "short" });
  const clean = (s = "") => s.replace(/\./g, "").slice(0, 3);
  return `${capitalize(clean(p.weekday))} ${p.day} ${clean(p.month)}`;
}

/** "sábado 30 de enero" (para "El ranking arranca el …"). */
export function formatLongEventDate(date: Date, timeZone = "America/Montevideo"): string {
  if (Number.isNaN(date.getTime())) return "";
  const p = parts(date, timeZone, { weekday: "long", day: "numeric", month: "long" });
  return `${p.weekday} ${p.day} de ${p.month}`;
}

export function nightsLabel(n: number): string {
  return `${n} ${n === 1 ? "noche" : "noches"} con la crew`;
}

export function membersLabel(n: number): string {
  return `${n} ${n === 1 ? "integrante" : "integrantes"}`;
}
