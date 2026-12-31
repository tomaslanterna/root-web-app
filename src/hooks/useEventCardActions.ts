"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEventRsvp, type RsvpPatch } from "@/hooks/useEventRsvp";
import { haptic } from "@/lib/haptics";
import type { Event } from "@/types/events";

/**
 * Lo que comparten las listas de tarjetas de eventos (home y buscador): "Voy" y el menú de mantener apretado.
 * `events` es la lista en pantalla y `onPatch` (estable) actualiza un evento en ella.
 */
export function useEventCardActions(events: readonly Event[], onPatch: (eventId: string, patch: RsvpPatch) => void) {
  const { setGoing, isLoggedIn } = useEventRsvp(onPatch);
  // Siempre la misma función para las tarjetas (están en React.memo): con una nueva en cada render se volvían a
  // dibujar todas al tocar "Voy" en una sola.
  const setGoingRef = useRef(setGoing);
  useEffect(() => {
    setGoingRef.current = setGoing;
  }, [setGoing]);
  const toggleGoing = useCallback((event: Event) => void setGoingRef.current(event, event.userRsvp !== "going"), []);

  const [menu, setMenu] = useState<{ id: string; anchor: DOMRect } | null>(null);
  const openMenu = useCallback((event: Event, anchor: DOMRect) => {
    haptic("light");
    setMenu({ id: event.id, anchor });
  }, []);
  const closeMenu = useCallback(() => setMenu(null), []);

  return {
    toggleGoing,
    openMenu,
    /** Tarjeta abierta en el menú: se esconde detrás de la vista previa. */
    openMenuId: menu?.id,
    /** Props de `EventContextMenu`. */
    menuProps: {
      event: menu ? events.find((item) => item.id === menu.id) ?? null : null,
      anchor: menu?.anchor ?? null,
      isLoggedIn,
      onClose: closeMenu,
      setGoing,
    },
  };
}
