import { CommunityList } from "@/components/communities/CommunityList";
import { PosterGridSkeleton } from "@/components/events/home/PosterGrid";
import type { SearchTab } from "./searchTabs";
import { USER_LAYOUT, USER_ROW, USER_ROW_TEXT } from "./UserSearchResults";

/** Carga de la búsqueda: cada pestaña muestra la forma de lo que va a traer. */
export function SearchResultsSkeleton({ tab }: { tab: SearchTab }) {
  return (
    <div role="status" aria-label="Buscando">
      <div aria-hidden="true" className="select-none">
        {tab === "usuarios" && (
          <div className={USER_LAYOUT}>
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className={`${USER_ROW} animate-pulse`}>
                <div className="size-[54px] shrink-0 rounded-full bg-[#16161A]" />
                <div className={`${USER_ROW_TEXT} min-h-[78px] !gap-2`}>
                  <div className="h-3.5 rounded-full bg-[#16161A]" style={{ width: `${42 + ((i * 13) % 32)}%` }} />
                  <div className="h-3 w-1/3 rounded-full bg-[#16161A]" />
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === "eventos" && (
          // Igual que los resultados: encabezado del día y la grilla de Afiches.
          <div className="flex flex-col gap-3.5">
            <div className="h-3.5 w-28 animate-pulse rounded-full bg-[#16161A]" />
            <PosterGridSkeleton />
          </div>
        )}
        {tab === "comunidades" && <CommunityList communities={[]} isLoading empty={null} />}
      </div>
    </div>
  );
}
