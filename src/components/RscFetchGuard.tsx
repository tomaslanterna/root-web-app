"use client";

import { installRscFetchGuard } from "@/lib/rscFetchGuard";

// Se instala al cargar el módulo (en la hidratación), antes de que la persona pueda tocar una tab.
// Por qué: ver src/lib/rscFetchGuard.ts.
installRscFetchGuard();

export function RscFetchGuard() {
  return null;
}
