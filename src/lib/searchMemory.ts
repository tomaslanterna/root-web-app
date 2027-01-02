/**
 * Lo que hay en el buscador (`/search`): texto, pestaña y últimos resultados.
 *
 * Vive fuera de la pantalla porque Next guarda vivas solo las últimas 3: al entrar varias pantallas adentro y volver, la
 * búsqueda se perdía (Tomás, 2/1). El texto y la pestaña van también a `sessionStorage`, por si la app recarga la página;
 * al abrir la app de nuevo se arranca sin nada. Los resultados quedan solo en memoria y se refrescan al volver.
 * Tests en `searchMemory.test.mjs`.
 */
export type SearchTab = "usuarios" | "eventos" | "comunidades";

/** Lo último que llegó, con la búsqueda a la que responde. */
export interface SearchResults {
  tab: SearchTab;
  query: string;
  items: { id: string }[];
}

export interface SearchState {
  /** Lo que dice el campo. */
  query: string;
  /** Lo que se busca: el texto, cuando se deja de escribir. */
  searched: string;
  tab: SearchTab;
  results: SearchResults | null;
}

const STORAGE_KEY = "root.search";
const TABS: readonly unknown[] = ["usuarios", "eventos", "comunidades"];
const EMPTY: SearchState = { query: "", searched: "", tab: "usuarios", results: null };

let state: SearchState | null = null;
const listeners = new Set<() => void>();

function readStored(): SearchState {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof stored?.query !== "string" || !TABS.includes(stored.tab)) return EMPTY;
    return { query: stored.query, searched: stored.query, tab: stored.tab, results: null };
  } catch {
    return EMPTY; // Sin almacenamiento (o con algo roto) el buscador arranca vacío.
  }
}

export function getSearch(): SearchState {
  state ??= readStored();
  return state;
}

/** En el servidor y al hidratar: el HTML es igual para todos. */
export function getServerSearch(): SearchState {
  return EMPTY;
}

export function updateSearch(change: Partial<SearchState> | ((current: SearchState) => Partial<SearchState>)): void {
  const current = getSearch();
  const next = { ...current, ...(typeof change === "function" ? change(current) : change) };
  state = next;
  if (next.query !== current.query || next.tab !== current.tab) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ query: next.query, tab: next.tab }));
    } catch {
      // Queda en memoria.
    }
  }
  listeners.forEach((listener) => listener());
}

/** Al cerrar sesión: la cuenta siguiente no ve qué buscó la anterior. */
export function forgetSearch(): void {
  state = EMPTY;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nada que borrar.
  }
  listeners.forEach((listener) => listener());
}

export function subscribeSearch(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
