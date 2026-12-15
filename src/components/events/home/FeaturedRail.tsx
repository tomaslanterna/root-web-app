"use client";

import "./home.css";
import * as React from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { eventPath } from "@/lib/eventPath";
import { parseEventDate } from "@/lib/eventDays";
import type { Event } from "@/types/events";
import { Poster, eventMeta } from "./EventHomeCards";

/**
 * Destacados que se achican con el scroll. Todo cuelga de `--p` (0 arriba, 1 colapsado), que pone la página en el
 * bloque fijo según cuánto se scrolleó: las tarjetas pasan de 212×264 a miniaturas de 52×52, la fecha y el texto se
 * desvanecen y al final de la fila aparece el "+" de organizadores.
 */
export const FEATURED_CARD = { width: 212, height: 264, thumb: 52 } as const;

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const lerp = (from: number, to: number) => `calc(${from}px + ${to - from}px * var(--p, 0))`;

function FeaturedCard({ event, priority }: { event: Event; priority: boolean }) {
  const date = parseEventDate(event.date);
  const valid = !Number.isNaN(date.getTime());
  const { time, place } = eventMeta(event);
  const meta = [time, place].filter(Boolean).join(" · ");

  return (
    <Link
      href={`${eventPath(event)}?origin=/events`}
      aria-label={[event.title, valid ? `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}` : "", meta].filter(Boolean).join(", ")}
      className="relative block shrink-0 snap-start overflow-hidden bg-[#16161A] outline-none focus-visible:shadow-[0_0_0_2px_var(--color-bg),0_0_0_4px_var(--color-accent)] active:scale-[0.98] transition-transform duration-[120ms] motion-reduce:transition-none"
      style={{
        width: lerp(FEATURED_CARD.width, FEATURED_CARD.thumb),
        height: lerp(FEATURED_CARD.height, FEATURED_CARD.thumb),
        borderRadius: lerp(18, 13),
      }}
    >
      <Poster event={event} priority={priority} sizes="212px" className="absolute inset-0" />
      <span aria-hidden="true" className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.1)] pointer-events-none" />
      {valid && (
        <span
          aria-hidden="true"
          className="home-glass-dark absolute top-2.5 left-2.5 min-w-[42px] px-2 pt-[7px] pb-[6px] rounded-[12px] flex flex-col items-center gap-[3px] text-[#F5F5F7]"
          style={{ opacity: "calc(1 - var(--p, 0) * 4)" }}
        >
          <span className="font-display text-[9px] leading-none tracking-[0.02em] text-white/75">{WEEKDAYS[date.getDay()]}</span>
          <span className="font-display text-[18px] leading-none tracking-[0.02em] tabular-nums">{date.getDate()}</span>
          <span className="font-display text-[9px] leading-none tracking-[0.02em] text-white/75">{MONTHS[date.getMonth()]}</span>
        </span>
      )}
      <span
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 pt-16 px-3.5 pb-3.5 flex flex-col gap-1 bg-gradient-to-b from-black/0 via-black/60 to-black/90"
        style={{ opacity: "calc(1 - var(--p, 0) * 3)" }}
      >
        <span className="text-[16px] font-bold leading-tight text-white truncate">{event.title}</span>
        {meta && <span className="text-[12px] leading-tight text-white/70 truncate">{meta}</span>}
      </span>
    </Link>
  );
}

function FeaturedSkeleton() {
  return (
    <span
      aria-hidden="true"
      className="block shrink-0 bg-[#16161A] animate-pulse"
      style={{ width: lerp(FEATURED_CARD.width, FEATURED_CARD.thumb), height: lerp(FEATURED_CARD.height, FEATURED_CARD.thumb), borderRadius: lerp(18, 13) }}
    />
  );
}

interface FeaturedRailProps {
  events: Event[];
  isLoading: boolean;
  /** Bloque del título: la página lo pliega con el scroll. */
  titleRef: React.Ref<HTMLDivElement>;
  /** Botón "+" del final (aparece al colapsar). */
  plusRef: React.Ref<HTMLDivElement>;
  onOpenOrganizers: () => void;
}

export function FeaturedRail({ events, isLoading, titleRef, plusRef, onOpenOrganizers }: FeaturedRailProps) {
  return (
    <section aria-labelledby="events-featured">
      <div ref={titleRef} className="overflow-hidden">
        <h2 id="events-featured" className="m-0 pt-4 pb-3.5 font-display text-[22px] leading-none tracking-[0.02em] text-[#F5F5F7]">
          Destacados
        </h2>
      </div>
      <div className="-mx-5 md:-mx-6 flex items-center pt-3.5 pb-0">
        <div
          className="min-w-0 flex-1 flex items-center overflow-x-auto hide-scrollbar snap-x snap-mandatory scroll-pl-5 md:scroll-pl-6 pl-5 md:pl-6"
          style={{ gap: lerp(12, 10), paddingRight: lerp(20, 10) }}
        >
          {isLoading && events.length === 0
            ? [0, 1, 2].map((i) => <FeaturedSkeleton key={i} />)
            : events.map((event, index) => <FeaturedCard key={event.id} event={event} priority={index < 2} />)}
        </div>
        {/* Separador y "+": solo en la fila de miniaturas. */}
        <div
          ref={plusRef}
          className="shrink-0 flex items-center overflow-hidden"
          style={{ width: `calc(${1 + 10 + FEATURED_CARD.thumb + 20}px * var(--p, 0))`, opacity: "var(--p, 0)" }}
        >
          <span aria-hidden="true" className="shrink-0 w-px h-8 bg-white/[0.12] mr-2.5" />
          <button
            type="button"
            onClick={onOpenOrganizers}
            aria-label="Publicar un evento"
            aria-haspopup="dialog"
            className="shrink-0 size-[52px] mr-5 md:mr-6 rounded-[13px] border border-accent bg-[rgba(212,255,0,0.06)] text-accent flex items-center justify-center hover:bg-[rgba(212,255,0,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <Plus className="size-6" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
