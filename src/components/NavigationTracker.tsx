"use client";

import { useTrackNavigation } from "@/hooks/useBackNavigation";

/**
 * Lleva la cuenta de las pantallas visitadas para que "volver" sepa si hay una pantalla previa.
 * La animación al cambiar de pantalla (también al volver) la hace PageTransition.
 */
export function NavigationTracker() {
  useTrackNavigation();
  return null;
}
