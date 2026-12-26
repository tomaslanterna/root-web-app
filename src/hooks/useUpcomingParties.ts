"use client";

import { useEffect, useState } from "react";
import { upcomingParties } from "@/lib/profileHeader";
import { loadScreenData, readScreenData } from "@/lib/screenData";
import { usersApi } from "@/services/users";
import type { Event } from "@/types/events";

/** Fiestas a las que va esa persona y todavía no terminaron. `null` mientras carga; si falla, ninguna. */
export function useUpcomingParties(username: string, viewerId: string): Event[] | null {
  // La clave lleva quién mira: en un perfil privado no todas las cuentas pueden verlas.
  const key = `profile-parties:${viewerId}:${username}`;
  const [events, setEvents] = useState<Event[] | null>(() => {
    const cached = readScreenData<Event[]>(key);
    return cached ? upcomingParties(cached, Date.now()) : null;
  });

  useEffect(() => {
    let active = true;
    // Sin ninguna, el backend manda `null` en vez de una lista vacía.
    loadScreenData(key, async () => ((await usersApi.getUserEvents(username)) ?? []) as Event[]).then(
      (list) => active && setEvents(upcomingParties(list, Date.now())),
      () => active && setEvents((current) => current ?? []),
    );
    return () => {
      active = false;
    };
  }, [key, username]);

  return events;
}
