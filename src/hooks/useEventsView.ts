"use client";

import { useCallback, useSyncExternalStore } from "react";
import { EVENTS_VIEW_KEY, parseEventsView, type EventsView } from "@/lib/eventDays";
import { readLocal, subscribeLocal, writeLocal } from "@/lib/localStore";

/**
 * Vista de la home (Afiches por defecto) y la última que eligió la persona en este teléfono. La página se arma
 * estática: en el servidor siempre es Afiches y al hidratar toma la guardada.
 */
export function useEventsView() {
  const view = useSyncExternalStore(
    subscribeLocal,
    () => parseEventsView(readLocal(EVENTS_VIEW_KEY)),
    () => "grid" as EventsView,
  );
  const setView = useCallback((next: EventsView) => writeLocal(EVENTS_VIEW_KEY, next), []);
  return [view, setView] as const;
}
