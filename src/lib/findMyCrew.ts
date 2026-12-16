/**
 * "Encontrar a mi crew" desde el contador de pasos de la home: a qué crew llevar. Primero la crew temporal de esta
 * fiesta, después las crews que la tienen entre sus eventos y al final las demás. Lógica pura (sin red) para testear.
 */

export interface FindCrewChoice {
  id: string;
  name: string;
  /** Es de esta fiesta (crew temporal o crew con el evento agregado). */
  forEvent: boolean;
  memberCount?: number;
  /** Texto chico abajo del nombre en la hoja (si no es de esta fiesta). */
  detail?: string;
}

interface TempCrewLike {
  id: string;
  name: string;
  memberCount?: number;
  event?: { id?: string | null } | null;
}

interface PermanentCrewLike {
  id: string;
  name: string;
  memberCount?: number;
  events?: unknown[] | null;
}

function crewHasEvent(crew: PermanentCrewLike, eventId: string): boolean {
  return (crew.events ?? []).some((event) => {
    if (typeof event === "string") return event === eventId;
    if (event && typeof event === "object") {
      const value = event as { id?: unknown; eventId?: unknown };
      return value.id === eventId || value.eventId === eventId;
    }
    return false;
  });
}

export function findCrewChoices(
  eventId: string,
  tempCrews: TempCrewLike[],
  permanentCrews: PermanentCrewLike[],
): FindCrewChoice[] {
  const seen = new Set<string>();
  const out: FindCrewChoice[] = [];
  const push = (choice: FindCrewChoice) => {
    if (seen.has(choice.id)) return;
    seen.add(choice.id);
    out.push(choice);
  };
  for (const crew of tempCrews) {
    if (crew.event?.id === eventId) push({ id: crew.id, name: crew.name, forEvent: true, memberCount: crew.memberCount });
  }
  for (const crew of permanentCrews) {
    if (crewHasEvent(crew, eventId)) push({ id: crew.id, name: crew.name, forEvent: true, memberCount: crew.memberCount });
  }
  for (const crew of permanentCrews) push({ id: crew.id, name: crew.name, forEvent: false, memberCount: crew.memberCount });
  return out;
}

/** Con una sola opción (o una sola de esta fiesta) se va directo; con varias se elige. */
export function directCrew(choices: FindCrewChoice[]): string | null {
  if (choices.length === 1) return choices[0].id;
  const forEvent = choices.filter((choice) => choice.forEvent);
  return forEvent.length === 1 ? forEvent[0].id : null;
}

/** Pantalla de búsqueda con `start=1`: si ya se aceptó compartir antes, arranca sola (pide los permisos que falten). */
export function finderPath(crewId: string): string {
  return `/crews/${encodeURIComponent(crewId)}/find?start=1`;
}
