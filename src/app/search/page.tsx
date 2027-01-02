"use client";

import "@/components/events/home/home.css";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { CommunityList } from "@/components/communities/CommunityList";
import { EventSearchResults } from "@/components/search/EventSearchResults";
import { SearchIntro, SearchNoResults } from "@/components/search/SearchMessages";
import { SearchResultsSkeleton } from "@/components/search/SearchResultsSkeleton";
import { UserSearchResults, type SearchedUser } from "@/components/search/UserSearchResults";
import { SEARCH_TABS, type SearchTab } from "@/components/search/searchTabs";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SearchField } from "@/components/ui/SearchField";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import type { RsvpPatch } from "@/hooks/useEventRsvp";
import { api } from "@/lib/api";
import { withKnownRsvps } from "@/lib/knownRsvps";
import { getSearch, getServerSearch, subscribeSearch, updateSearch } from "@/lib/searchMemory";
import type { Community } from "@/types/communities";
import type { Event } from "@/types/events";

export default function SearchPage() {
  const goBack = useBackNavigation("/events");
  const inputRef = useRef<HTMLInputElement>(null);

  // Fuera de la pantalla, así al volver sigue la misma búsqueda aunque Next ya la haya descartado.
  const { query, searched, tab: activeTab, results } = useSyncExternalStore(subscribeSearch, getSearch, getServerSearch);

  const searchedQuery = searched.trim();
  // Resultados de otra pestaña o de otra búsqueda no se muestran: mientras llegan los de esta va el esqueleto.
  const items = searchedQuery && results?.tab === activeTab && results.query === searchedQuery ? results.items : null;
  const isLoading = !!searchedQuery && !items;

  // Foco en el campo al abrir. Si ya hay una búsqueda (se vuelve de un resultado) no, así el teclado no la tapa.
  useEffect(() => {
    if (!getSearch().query) inputRef.current?.focus({ preventScroll: true });
  }, []);

  // Debounce the query
  useEffect(() => {
    const handler = setTimeout(() => updateSearch({ searched: query }), 400);
    return () => clearTimeout(handler);
  }, [query]);

  // Ejecutar búsqueda. También corre al volver a mostrarse la pantalla guardada (<Activity>): ahí ya están los
  // resultados de esta misma búsqueda y se refrescan por atrás, sin esqueleto.
  useEffect(() => {
    if (!searchedQuery) return;
    let active = true;

    const fetchSearch = async () => {
      const typeMap: Record<SearchTab, string> = {
        usuarios: "USER",
        eventos: "EVENT",
        comunidades: "COMMUNITY",
      };

      try {
        const response = await api.post("/v1/search", {
          query: searchedQuery,
          type: typeMap[activeTab],
          country: "AR",
        });
        if (!active) return;
        const items = response.data.results || [];
        updateSearch({
          results: {
            tab: activeTab,
            query: searchedQuery,
            items: activeTab === "eventos" ? withKnownRsvps<Event>(items) : items,
          },
        });
      } catch (err) {
        console.error("Search error", err);
        if (!active) return;
        updateSearch(({ results: current }) => ({
          results:
            current?.tab === activeTab && current.query === searchedQuery
              ? current
              : { tab: activeTab, query: searchedQuery, items: [] },
        }));
      }
    };

    fetchSearch();
    return () => {
      active = false;
    };
  }, [searchedQuery, activeTab]);

  // Voy desde las tarjetas y el menú de mantener apretado.
  const patchEvent = useCallback((eventId: string, patch: RsvpPatch) => {
    updateSearch(({ results: current }) => ({
      results:
        current?.tab === "eventos"
          ? { ...current, items: current.items.map((item) => (item.id === eventId ? { ...item, ...patch } : item)) }
          : current,
    }));
  }, []);

  const setActiveTab = (tab: SearchTab) => updateSearch({ tab });

  const changeQuery = (value: string) => {
    updateSearch({ query: value });
    // Al borrar con la X se sigue escribiendo.
    if (!value) inputRef.current?.focus();
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-bg pb-[calc(var(--root-mobile-nav-clearance)+1rem)] text-ink md:pb-16">
      <ScreenHeader
        title="Buscar"
        onBack={goBack}
        className="max-w-7xl px-5 md:px-6"
        field={
          <SearchField
            inputRef={inputRef}
            value={query}
            onChange={changeQuery}
            label="Buscar eventos, usuarios o comunidades"
            placeholder="Eventos, usuarios o comunidades"
          />
        }
      >
        <div className="flex items-center justify-between gap-3 pb-3.5">
          {/* Los chips de la home, sin su blur: en el celular quedan sobre la barra de vidrio, que ya desenfoca. */}
          <div role="tablist" aria-label="Qué buscar" className="flex min-w-0 items-center gap-2">
            {SEARCH_TABS.map(({ id, label }) => {
              const active = activeTab === id;
              return (
                <div key={id} role="presentation" data-active={active || undefined} className="home-chip glass backdrop-filter-none!">
                  <button
                    type="button"
                    role="tab"
                    id={`search-tab-${id}`}
                    aria-selected={active}
                    aria-controls="search-panel"
                    onClick={() => setActiveTab(id)}
                    className="inline-flex cursor-pointer items-center whitespace-nowrap px-3 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {label}
                  </button>
                </div>
              );
            })}
          </div>
          <span role="status" className="shrink-0 text-[13px] tabular-nums text-[#8E8E93]">
            {!!items?.length && (
              <>
                {items.length}
                {/* En el celular va solo el número: con la palabra queda pegado a "Comunidades". */}
                <span className="max-sm:sr-only">{items.length === 1 ? " resultado" : " resultados"}</span>
              </>
            )}
          </span>
        </div>
      </ScreenHeader>

      <div
        id="search-panel"
        role="tabpanel"
        aria-labelledby={`search-tab-${activeTab}`}
        className="relative z-[1] mx-auto w-full max-w-7xl flex-1 px-5 pb-20 pt-2 md:px-6"
      >
        {!searchedQuery && <SearchIntro tab={activeTab} />}
        {isLoading && <SearchResultsSkeleton tab={activeTab} />}
        {items?.length === 0 && <SearchNoResults query={searchedQuery} tab={activeTab} onSelectTab={setActiveTab} />}

        {!!items?.length && activeTab === "usuarios" && <UserSearchResults users={items as SearchedUser[]} />}
        {!!items?.length && activeTab === "eventos" && <EventSearchResults events={items as Event[]} onPatch={patchEvent} />}
        {!!items?.length && activeTab === "comunidades" && <CommunityList communities={items as Community[]} empty={null} />}
      </div>
    </div>
  );
}
