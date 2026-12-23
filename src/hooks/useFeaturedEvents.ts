"use client";

import { useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { useEventCountry } from "@/hooks/useEventCountry";
import { INTERESTS_UPDATED } from "@/hooks/useInterests";
import { eventsApi } from "@/services/events";
import { useMutation } from "@/hooks/useMutation";
import { featuredFromResponse } from "@/lib/sponsoredEvents";
import { loadScreenData } from "@/lib/screenData";
import type { EventCountry } from "@/lib/eventCountry";
import type { Event } from "@/types/events";

/** Últimos destacados cargados, por usuario y país: al volver a la pantalla se muestran al instante y se refrescan por detrás. */
let featuredCache: { userId: string; country: EventCountry; events: Event[] } | null = null;

/**
 * Eventos marcados como destacados (isFeatured) y los patrocinados en su lugar fijo, independientes de los filtros del listado. Con sesión vienen
 * ordenados según los intereses musicales: se vuelven a pedir al iniciar sesión y al guardar intereses. Si cambia el
 * país, EventsPage monta la pantalla de nuevo: por eso acá no se mezclan los de uno y otro.
 */
export function useFeaturedEvents() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const { country } = useEventCountry();
  const load = useMutation<Event[], EventCountry>(async (requested) => {
    const response = await loadScreenData(`featured-request:${userId}:${requested}`, () => eventsApi.getFeaturedEvents(requested));
    const events: Event[] = response?.data ?? [];
    const featured = featuredFromResponse(events);
    featuredCache = { userId, country: requested, events: featured };
    return featured;
  });
  const cached =
    featuredCache && featuredCache.userId === userId && featuredCache.country === country
      ? featuredCache.events
      : undefined;
  const { mutate } = load;

  useEffect(() => {
    if (country) void mutate(country).catch(() => undefined);
  }, [mutate, user?.id, country]);

  useEffect(() => {
    if (!country) return;
    const reload = () => void mutate(country).catch(() => undefined);
    window.addEventListener(INTERESTS_UPDATED, reload);
    return () => window.removeEventListener(INTERESTS_UPDATED, reload);
  }, [mutate, country]);

  return {
    featuredEvents: load.data ?? cached ?? [],
    isLoading: load.isLoading,
    refresh: () => (country ? mutate(country).catch(() => undefined) : Promise.resolve(undefined)),
  };
}
