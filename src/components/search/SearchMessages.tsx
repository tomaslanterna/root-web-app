import { CalendarDays, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SEARCH_TABS, type SearchTab } from "./searchTabs";

/** Dice solo los campos en los que busca el backend. */
const INTRO: Record<SearchTab, { icon: LucideIcon; title: string; text: string }> = {
  usuarios: { icon: UserRound, title: "Buscá a tu gente", text: "Por nombre o usuario." },
  eventos: { icon: CalendarDays, title: "Buscá una fiesta", text: "Por nombre o lugar." },
  comunidades: { icon: UsersRound, title: "Buscá una comunidad", text: "Por nombre o descripción." },
};

/** Antes de buscar, con el estilo de `CommunitiesEmptyState`. Va arriba, no centrado: abajo está el teclado. */
export function SearchIntro({ tab }: { tab: SearchTab }) {
  const { icon: Icon, title, text } = INTRO[tab];
  return (
    <section className="flex flex-col items-center px-2 pt-16 text-center">
      <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06]">
        <Icon className="size-8 text-ink" aria-hidden="true" />
      </div>
      <h2 className="m-0 text-balance font-display text-[22px] leading-tight md:text-[26px]">{title}</h2>
      <p className="m-0 mt-3 text-[15px] leading-relaxed text-ink-2">{text}</p>
    </section>
  );
}

interface SearchNoResultsProps {
  query: string;
  tab: SearchTab;
  onSelectTab: (tab: SearchTab) => void;
}

/** Sin resultados, como `CommunitiesNoResults`: ofrece buscar lo mismo en las otras pestañas. */
export function SearchNoResults({ query, tab, onSelectTab }: SearchNoResultsProps) {
  const current = SEARCH_TABS.find(({ id }) => id === tab);
  return (
    <section role="status" className="flex flex-col items-center px-2 py-12 text-center">
      <p className="m-0 max-w-full break-words text-base font-semibold">No encontramos “{query}”</p>
      <p className="m-0 mt-1.5 text-[15px] text-ink-2">No hay coincidencias en {current?.label}.</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {SEARCH_TABS.filter(({ id }) => id !== tab).map(({ id, label }) => (
          <Button key={id} variant="secondary" size="sm" onClick={() => onSelectTab(id)}>
            Buscar en {label}
          </Button>
        ))}
      </div>
    </section>
  );
}
