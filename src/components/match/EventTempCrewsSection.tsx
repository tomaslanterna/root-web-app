"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Plus, Users } from "lucide-react";
import { useRequireKyc } from "@/hooks/useRequireKyc";
import { cn } from "@/lib/utils";
import { Panel, PanelRow, SectionLabel, SectionSkeleton, glassPillInner } from "@/components/events/detail/DetailBits";
import { TempCrewLaneCard, TempCrewLaneEnd } from "@/components/match/TempCrewCards";
import { AlreadyInEventCrewModal, CreateTempCrewSheet, JoinTempCrewSheet } from "@/components/match/TempCrewSheets";
import type { TempCrewEventRef, TempCrewSummary } from "@/types/tempCrews";
import { eventPath } from "@/lib/eventPath";

export const TEMP_CREWS_ANCHOR = "crews-para-ir";
const LANE_MAX = 3;

interface EventTempCrewsSectionProps {
  event: TempCrewEventRef;
  crews: TempCrewSummary[];
  total: number;
  viewerCrewId: string | null;
  /** Para refrescar la lista después de pedir unirse. */
  onChanged?: () => void;
  className?: string;
}

/**
 * Crews temporales en el detalle del evento: un carrusel con hasta 3, "Unirme a una crew" al final (lleva a la lista
 * completa) y una fila con cuántas admiten gente y "+ Crear".
 * Tocar una crew en la que no estás abre la hoja para pedir unirte; si ya estás, la creaste o ya pediste,
 * abre su detalle. Si ya tenés otra crew en este evento, avisa que solo se puede estar en una.
 */
export function EventTempCrewsSection({ event, crews, total, viewerCrewId, onChanged, className }: EventTempCrewsSectionProps) {
  const router = useRouter();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [joining, setJoining] = useState<TempCrewSummary | null>(null);
  const [isAlreadyOpen, setIsAlreadyOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Pedir entrar o armar una crew temporal pide identidad verificada (sin sesión lleva a /login).
  const requireKyc = useRequireKyc();
  const openJoin = (crew: TempCrewSummary) =>
    requireKyc(() => {
      // Solo se puede estar en una crew temporal por evento.
      if (viewerCrewId && viewerCrewId !== crew.id) {
        setIsAlreadyOpen(true);
        return;
      }
      setJoining(crew);
    });
  const listHref = eventPath(event, "crews");
  const lane = crews.slice(0, LANE_MAX);

  const openCreate = () => requireKyc(() => setIsCreateOpen(true));

  return (
    <section id={TEMP_CREWS_ANCHOR} aria-labelledby={`${TEMP_CREWS_ANCHOR}-title`} className={cn("scroll-mt-32", className)}>
      <SectionLabel id={`${TEMP_CREWS_ANCHOR}-title`}>Crews para ir</SectionLabel>

      {lane.length > 0 && (
        <div
          aria-label="Algunas crews que admiten gente"
          className="-mx-5 mt-3 px-5 scroll-px-5 pb-1 flex gap-3 overflow-x-auto overscroll-x-contain snap-x snap-mandatory hide-scrollbar md:mx-0 md:px-0 md:scroll-px-0 xl:grid xl:grid-cols-[repeat(3,minmax(0,1fr))_156px] xl:overflow-visible"
        >
          {lane.map((crew) => (
            <TempCrewLaneCard key={crew.id} crew={crew} onRequestJoin={openJoin} />
          ))}
          <TempCrewLaneEnd href={listHref} total={total} />
        </div>
      )}

      <Panel>
        <PanelRow
          icon={Users}
          title={viewerCrewId ? "Ya tenés crew para esta fiesta" : "Armá una crew para ir"}
          detail={
            total > 0
              ? `${total} ${total === 1 ? "crew admite" : "crews admiten"} gente`
              : viewerCrewId
                ? undefined
                : "Nadie armó una todavía"
          }
          trailing={
            <span className="glass shrink-0 rounded-full">
              {viewerCrewId ? (
                <Link href={`/crews/${viewerCrewId}`} className={glassPillInner}>
                  Ver tu crew
                </Link>
              ) : (
                <button type="button" onClick={openCreate} aria-label="Crear una crew para esta fiesta" className={glassPillInner}>
                  <Plus className="size-[14px] text-accent" strokeWidth={2.4} aria-hidden="true" /> Crear
                </button>
              )}
            </span>
          }
        />
      </Panel>

      <AlreadyInEventCrewModal viewerCrewId={viewerCrewId} isOpen={isAlreadyOpen} onClose={() => setIsAlreadyOpen(false)} />
      <JoinTempCrewSheet
        crew={joining}
        onClose={() => setJoining(null)}
        onSent={(crew) => {
          setJoining(null);
          setToast(`Solicitud enviada a ${crew.name}`);
          onChanged?.();
        }}
      />
      {toast && (
        <div role="status" className="fixed left-4 right-4 bottom-[calc(6.5rem+var(--root-safe-bottom))] z-40 mx-auto max-w-sm h-12 px-4 rounded-2xl bg-ink text-bg text-sm font-semibold flex items-center gap-2 shadow-[0_12px_40px_rgba(0,0,0,0.5)] animate-fade-in">
          <Check className="size-[18px]" aria-hidden="true" /> {toast}
        </div>
      )}

      <CreateTempCrewSheet
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        event={event}
        onCreated={(crew) => {
          setIsCreateOpen(false);
          router.push(`/crews/${crew.id}`);
        }}
      />
    </section>
  );
}

/** Lugar reservado mientras cargan las crews, con la misma forma que la sección vacía (evita el salto). */
export function EventTempCrewsSkeleton({ className }: { className?: string }) {
  return <SectionSkeleton className={className} />;
}
