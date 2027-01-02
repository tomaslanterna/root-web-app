import type { SearchTab } from "@/lib/searchMemory";

export type { SearchTab };

export const SEARCH_TABS: { id: SearchTab; label: string }[] = [
  { id: "usuarios", label: "Usuarios" },
  { id: "eventos", label: "Eventos" },
  { id: "comunidades", label: "Comunidades" },
];
