"use client";

import { useEffect } from "react";
import { useMutation } from "@/hooks/useMutation";
import type { EventCountry } from "@/lib/eventCountry";
import { eventsApi } from "@/services/events";

/** Las zonas cambian cuando se carga o termina un evento: alcanza con pedirlas cada tanto. */
const FRESH_MS = 5 * 60 * 1000;
const NO_ZONES: readonly string[] = [];
const cache = new Map<EventCountry, { names: readonly string[]; at: number }>();

/**
 * Zonas con eventos próximos en ese país, de la que tiene más a la que tiene menos. Se piden cuando `enabled` (al abrir
 * el filtro), no al abrir la app. Si falla queda vacío y el filtro sigue andando escribiendo la ciudad.
 */
export function useEventZones(country: EventCountry | null, enabled: boolean): readonly string[] {
  const { mutate, data } = useMutation(async (requested: EventCountry) => {
    const names = (await eventsApi.getEventZones(requested)).map((zone) => zone.name);
    cache.set(requested, { names, at: Date.now() });
    return { country: requested, names };
  });

  useEffect(() => {
    if (!enabled || !country) return;
    const known = cache.get(country);
    if (known && Date.now() - known.at < FRESH_MS) return;
    void mutate(country).catch(() => undefined);
  }, [enabled, country, mutate]);

  if (!country) return NO_ZONES;
  return (data?.country === country ? data.names : cache.get(country)?.names) ?? NO_ZONES;
}
