"use client";

import { useEffect } from "react";
import { useMutation } from "@/hooks/useMutation";
import type { EventCountry } from "@/lib/eventCountry";
import { eventsApi } from "@/services/events";

/** Las zonas cambian cuando se carga o termina un evento: alcanza con pedirlas cada tanto. */
const FRESH_MS = 5 * 60 * 1000;
const NO_ZONES: readonly string[] = [];
const cache = new Map<EventCountry, { names: readonly string[]; at: number }>();

/** Las zonas ya pedidas de ese país, sin ir a la red. */
export function knownEventZones(country: EventCountry | null): readonly string[] {
  return (country && cache.get(country)?.names) || NO_ZONES;
}

/** Las zonas de ese país, de memoria si son recientes. */
export async function loadEventZones(country: EventCountry): Promise<readonly string[]> {
  const known = cache.get(country);
  if (known && Date.now() - known.at < FRESH_MS) return known.names;
  const names = (await eventsApi.getEventZones(country)).map((zone) => zone.name);
  cache.set(country, { names, at: Date.now() });
  return names;
}

/**
 * Zonas con eventos próximos en ese país, de la que tiene más a la que tiene menos. Se piden cuando `enabled` (al abrir
 * el filtro), no al abrir la app. Si falla queda vacío y el filtro sigue andando escribiendo la ciudad.
 */
export function useEventZones(country: EventCountry | null, enabled: boolean): readonly string[] {
  const { mutate, data } = useMutation(async (requested: EventCountry) => ({
    country: requested,
    names: await loadEventZones(requested),
  }));

  useEffect(() => {
    if (!enabled || !country) return;
    const known = cache.get(country);
    if (known && Date.now() - known.at < FRESH_MS) return;
    void mutate(country).catch(() => undefined);
  }, [enabled, country, mutate]);

  if (!country) return NO_ZONES;
  return (data?.country === country ? data.names : cache.get(country)?.names) ?? NO_ZONES;
}
