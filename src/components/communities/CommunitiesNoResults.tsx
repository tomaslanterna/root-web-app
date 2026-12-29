import { Button } from "@/components/ui/Button";

interface CommunitiesNoResultsProps {
  query: string;
  scope: "explore" | "mine";
  /** Busca lo mismo en la otra pestaña: "Descubrir" no lista las comunidades donde ya estás. */
  onSwitch: () => void;
}

export function CommunitiesNoResults({ query, scope, onSwitch }: CommunitiesNoResultsProps) {
  return (
    <section role="status" className="flex flex-col items-center px-2 py-12 text-center">
      <p className="m-0 max-w-full break-words text-base font-semibold">No encontramos “{query}”</p>
      <p className="m-0 mt-1.5 text-[15px] text-ink-2">
        {scope === "explore" ? "Puede que ya estés en esa comunidad." : "Puede que todavía no te hayas sumado."}
      </p>
      <Button variant="secondary" size="sm" className="mt-5" onClick={onSwitch}>
        {scope === "explore" ? "Buscar en Mis comunidades" : "Buscar en Descubrir"}
      </Button>
    </section>
  );
}
