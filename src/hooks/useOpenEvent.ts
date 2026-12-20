"use client";

import { eventsApi } from "@/services/events";
import type { Event } from "@/types/events";

/**
 * Para los links a un evento desde un listado: al tocarlo, el detalle abre con lo que ya se sabe del evento y el
 * pedido del detalle completo sale en ese momento (ver `src/lib/eventPreview.ts`). Se llama en el `onClick` del link,
 * no al apoyar el dedo: así hacer scroll no dispara pedidos.
 */
export function useOpenEvent(): (event: Event) => void {
  return openEvent;
}

function openEvent(event: Event) {
  eventsApi.openEvent(event);
}
