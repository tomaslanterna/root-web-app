"use client";

import { useCrewFinderAutoShare } from "@/hooks/useCrewFinderAutoShare";

/** Montado una vez en el layout: "compartir en las fiestas" de Buscar a la crew. No pinta nada. */
export function CrewFinderAutoShare() {
  useCrewFinderAutoShare();
  return null;
}
