"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { loadEventZones } from "@/hooks/useEventZones";
import { EVENT_COUNTRIES, getEventCountryState, setLinkCountry, type EventCountry } from "@/lib/eventCountry";
import {
  cityText,
  eventsLinkPath,
  linkDates,
  matchZone,
  parseEventsLink,
  type EventsLink,
  type LinkedFilters,
  type TemporalPreset,
} from "@/lib/eventsLink";

/** Con null el router de Next se entera del cambio (ver useCanonicalEventUrl). */
const replaceUrl = (path: string) => window.history.replaceState(null, "", path);

/** Saca los filtros de la URL: los que están puestos quedan, pero ya no los manda el link. */
export function forgetEventsLink() {
  if (window.location.pathname === "/events" && window.location.search) replaceUrl("/events");
}

/** Con mala conexión no se hace esperar la lista: se busca la ciudad como texto. */
const ZONES_TIMEOUT_MS = 4000;
function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ZONES_TIMEOUT_MS)),
  ]);
}

/** La ciudad del link: la zona del país que se ve o, si ahí no existe y el link no dice país, la del otro. */
async function resolveCity(link: EventsLink, country: EventCountry): Promise<{ location: string; country: EventCountry }> {
  if (!link.city) return { location: "", country };
  const others = link.country ? [] : EVENT_COUNTRIES.map(({ code }) => code).filter((code) => code !== country);
  for (const candidate of [country, ...others]) {
    const zones = await withTimeout(loadEventZones(candidate)).catch(() => null);
    // Sin la lista no se puede saber si es del otro país.
    if (!zones) break;
    const location = matchZone(link.city, zones);
    if (location) return { location, country: candidate };
  }
  return { location: cityText(link.city), country };
}

interface EventsLinkOptions {
  country: EventCountry | null;
  /** Los filtros que se ven ahora. */
  current: LinkedFilters;
  onApply: (filters: LinkedFilters, preset: TemporalPreset) => void;
}

/**
 * Aplica los filtros de un link (/events?city=...&when=...) al abrir la pantalla o si llega otro link con la
 * pantalla abierta. Cuando se cambia un filtro a mano, la URL vuelve a /events: si no, al recargar o volver de un
 * evento el link los pisaría. Usa useSearchParams: va adentro de un Suspense (EventsLinkSync).
 */
export function useEventsLink({ country, current, onApply }: EventsLinkOptions) {
  const search = useSearchParams().toString();
  const shown = JSON.stringify(current);
  const shownRef = useRef(shown);
  const applyRef = useRef(onApply);
  /** Lo que puso el link, mientras siga mandando. */
  const fromLink = useRef<string | null>(null);

  useEffect(() => {
    applyRef.current = onApply;
  });

  useEffect(() => {
    shownRef.current = shown;
    if (fromLink.current === null || fromLink.current === shown) return;
    fromLink.current = null;
    forgetEventsLink();
  }, [shown]);

  useEffect(() => {
    const now = new Date();
    const link = parseEventsLink(window.location.search, now);
    if (!link) return;
    // Un link sin country es del propio: deja de valer el que haya puesto un link anterior. El cambio vuelve a pasar por acá.
    const wrongCountry = link.country ? link.country !== country : getEventCountryState().linkCountry !== null;
    if (wrongCountry) {
      setLinkCountry(link.country);
      return;
    }
    if (!country) return;

    let active = true;
    const before = shownRef.current;
    void resolveCity(link, country).then((city) => {
      if (!active) return;
      // Tocó un filtro mientras se buscaba la ciudad: gana lo que eligió.
      if (shownRef.current !== before) return forgetEventsLink();
      // Se completa la URL con country=, así el link queda explícito.
      if (city.country !== country) return replaceUrl(eventsLinkPath({ ...link, country: city.country }));
      const { preset, startDate, endDate } = linkDates(link, now);
      const filters: LinkedFilters = {
        location: city.location,
        startDate,
        endDate,
        going: link.going,
        afters: link.afters,
      };
      fromLink.current = JSON.stringify(filters);
      applyRef.current(filters, preset);
    });
    return () => {
      active = false;
    };
  }, [search, country]);
}
