/**
 * "Voy" que ya se conocen en esta sesión, en memoria: los que trajo el listado o el detalle y los que se tocaron.
 *
 * `POST /v1/search` todavía no manda `userRsvp`: sin esto, el buscador mostraba sin marcar un evento al que ya vas y
 * perdía el "Voy" recién tocado al volver. Lo escribe `src/services/events.ts`. Tests en `knownRsvps.test.mjs`.
 */

type Rsvp = "going" | "not_going" | null;

interface RsvpEvent {
  id: string;
  userRsvp?: Rsvp;
}

const known = new Map<string, Rsvp>();

export function rememberRsvp(eventId: string, rsvp: Rsvp | undefined): void {
  known.set(eventId, rsvp ?? null);
}

/** Completa `userRsvp` con lo que ya se sabe. Si la respuesta lo trae, manda la respuesta. */
export function withKnownRsvps<T extends RsvpEvent>(events: readonly T[]): T[] {
  return events.map((event) => {
    const rsvp = event.userRsvp ? undefined : known.get(event.id);
    return rsvp ? { ...event, userRsvp: rsvp } : event;
  });
}

/** Al cerrar sesión: la cuenta siguiente no ve los "Voy" de la anterior. */
export function forgetRsvps(): void {
  known.clear();
}
