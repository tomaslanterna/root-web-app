"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Callout, SectionLabel, glassRoundInner } from "@/components/events/detail/DetailBits";
import { cn } from "@/lib/utils";
import { useRequireKyc } from "@/hooks/useRequireKyc";
import { AfterCard, AftersLaneEnd } from "@/components/afters/AfterCard";
import type { AftersEventSummary } from "@/types/afters";
import { eventPath, type EventLinkRef } from "@/lib/eventPath";

export const AFTERS_ANCHOR = "afters";
const LANE_MAX = 3;

/**
 * Sección "Afters" del detalle del evento, después de los RRPP. Usa lo que viene en el evento
 * (`event.afters`), sin otro request. Si no hay afters queda "¿Hay after? Subilo".
 */
export function EventAftersSection({ event, afters, className }: { event: EventLinkRef; afters: AftersEventSummary; className?: string }) {
  const eventId = event.id;
  const router = useRouter();
  const requireKyc = useRequireKyc();
  const lane = afters.preview.slice(0, LANE_MAX);
  const total = afters.total;

  return (
    <section id={AFTERS_ANCHOR} aria-labelledby={`${AFTERS_ANCHOR}-title`} className={cn("scroll-mt-32", className)}>
      <SectionLabel id={`${AFTERS_ANCHOR}-title`}>Afters</SectionLabel>

      {lane.length > 0 && (
        <div
          role="list"
          aria-label="Algunos afters"
          className="-mx-5 mt-3 px-5 scroll-px-5 pb-1 flex gap-3 overflow-x-auto overflow-y-hidden overscroll-x-contain snap-x snap-mandatory hide-scrollbar md:mx-0 md:px-0 md:scroll-px-0 2xl:grid 2xl:grid-cols-[repeat(3,minmax(0,1fr))_156px] 2xl:overflow-visible"
        >
          {lane.map((after) => (
            // La columna del detalle es angosta: en grilla recién desde 2xl, antes carrusel con tarjetas enteras.
            <AfterCard key={after.id} after={after} className="xl:w-[236px] 2xl:w-auto" />
          ))}
          <AftersLaneEnd total={total} href={eventPath(event, "afters")} className="xl:w-[150px] 2xl:w-auto" />
        </div>
      )}

      <Callout title={total > 0 ? "¿Hay otro after?" : "¿Hay after?"} detail="Subilo y que la noche siga">
        <span className="glass shrink-0 rounded-full">
          <button
            type="button"
            aria-label="Subir un after"
            onClick={() => requireKyc(() => router.push(`/afters/new?eventId=${encodeURIComponent(eventId)}`))}
            className={glassRoundInner}
          >
            <Plus className="size-5" strokeWidth={2.2} aria-hidden="true" />
          </button>
        </span>
      </Callout>
    </section>
  );
}
