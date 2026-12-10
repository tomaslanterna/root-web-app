import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface CommunitiesEmptyStateProps {
  /** Pestaña donde se muestra: "explore" = no hay ninguna comunidad; "mine" = no se sumó a ninguna. */
  scope: "explore" | "mine";
  /** Los RRPP y ADMIN pueden crear la primera desde acá. */
  canCreate: boolean;
  onCreate: () => void;
  onExplore: () => void;
}

/** Comunidades sin nada para mostrar. Ocupa el alto libre de la pantalla, con el estilo de `AccountRequiredScreen`. */
export function CommunitiesEmptyState({ scope, canCreate, onCreate, onExplore }: CommunitiesEmptyStateProps) {
  const isMine = scope === "mine";

  return (
    <section
      aria-labelledby="communities-empty-title"
      className="flex flex-1 flex-col items-center justify-center px-2 py-10 text-center motion-safe:animate-fade-in"
    >
      <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10">
        <Users className="size-8 text-accent" aria-hidden="true" />
      </div>
      <h2 id="communities-empty-title" className="m-0 max-w-sm text-balance font-display text-[22px] leading-tight md:text-[26px]">
        {isMine ? "Todavía no estás en ninguna comunidad" : "Todavía no hay comunidades"}
      </h2>
      <p className="m-0 mt-3 max-w-xs text-balance text-[15px] leading-relaxed text-ink-2">
        {isMine
          ? "Sumate a una para chatear y enterarte de sus eventos."
          : canCreate
            ? "Creá la primera y juntá a tu gente."
            : "Las crean los RRPP. Cuando haya una, la vas a ver acá."}
      </p>
      <div className="mt-8 w-full max-w-sm">
        {isMine ? (
          <Button size="full" onClick={onExplore}>Descubrir comunidades</Button>
        ) : canCreate ? (
          <Button size="full" onClick={onCreate}>
            <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" /> Crear comunidad
          </Button>
        ) : (
          <Link
            href="/events"
            className="flex h-12 w-full items-center justify-center rounded-control border border-line-strong bg-surface-2 text-[15px] font-semibold text-ink transition-[background-color,transform] duration-200 ease-out hover:bg-[#23272D] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Ver eventos
          </Link>
        )}
      </div>
    </section>
  );
}
