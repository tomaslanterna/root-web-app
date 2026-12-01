"use client";

import { useEffect, useState } from "react";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { getMyEventBadge } from "@/services/badges";

/** Fin de un evento: end_date si es válido y posterior al inicio; si no, inicio + 4 h (misma regla que el backend). */
export function eventEndTime(date: string, endDate?: string | null): number {
  const start = parseEventRealDate(date).getTime();
  const end = endDate ? parseEventRealDate(endDate).getTime() : NaN;
  if (!Number.isNaN(end) && !Number.isNaN(start) && end > start) return end;
  return Number.isNaN(start) ? NaN : start + 4 * 60 * 60 * 1000;
}

export type EventReviewLink = "write" | "view" | null;

/**
 * "Dejar reseña" solo tiene sentido si el evento ya terminó y la persona estuvo (tiene la insignia del evento, que es
 * donde vive el formulario de reseña). Antes el link aparecía siempre, también en eventos futuros, y llevaba al perfil
 * sin nada para completar. Devuelve "write" si puede reseñar, "view" si ya reseñó y null si no corresponde.
 */
export function useEventReviewLink(
  event: { id: string; date: string; endDate?: string | null } | null,
  loggedIn: boolean,
): EventReviewLink {
  const [link, setLink] = useState<{ eventId: string; value: EventReviewLink } | null>(null);
  const endsAt = event ? eventEndTime(event.date, event.endDate) : NaN;
  const eventId = event?.id;

  useEffect(() => {
    // Evento futuro o en curso (o sin fecha válida): no hay reseña. NaN >= x es false.
    if (!eventId || !loggedIn || !(Date.now() >= endsAt)) return;
    let active = true;
    getMyEventBadge(eventId)
      .then((badge) => { if (active) setLink({ eventId, value: badge.review ? "view" : "write" }); })
      .catch(() => { if (active) setLink({ eventId, value: null }); }); // 404: no estuvo en el evento
    return () => { active = false; };
  }, [eventId, loggedIn, endsAt]);

  return link && link.eventId === eventId && loggedIn ? link.value : null;
}
