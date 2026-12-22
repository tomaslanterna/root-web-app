"use client";

import "./event-detail.css";
import "@/components/events/home/home.css";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Info } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { RrppList } from "@/components/events/EventRRPPsSection";
import { cn } from "@/lib/utils";
import type { TierRow } from "@/lib/eventDetail";
import type { EventRRPP } from "@/types/events";

type Tab = "ticketera" | "rrpp";

interface EventTicketsSheetProps {
  open: boolean;
  onClose: () => void;
  eventId: string;
  title: string;
  /** "Martes 29 dic · 23:59 · Open Park". */
  subtitle: string;
  flyer: string | null;
  /** null: el backend todavía no tiene información de entradas. */
  tiers: TierRow[] | null;
  rrpps: EventRRPP[];
  ticketUrl?: string | null;
  signupHref: string;
  onGoToTicketera: () => void;
  onOpenRrpp: (rrpp: EventRRPP) => void;
}

const tabId = (tab: Tab) => `event-tickets-tab-${tab}`;
const panelId = "event-tickets-panel";

function Note({ children }: { children: string }) {
  return (
    <p className="m-0 flex gap-2 text-[12.5px] leading-[1.45] text-[#8E8E93]">
      <Info className="mt-px size-[15px] shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/** Hoja "Entradas": lotes de la ticketera oficial y RRPP que venden con su link. */
export function EventTicketsSheet(props: EventTicketsSheetProps) {
  const { open, onClose, title, subtitle, flyer, rrpps, onGoToTicketera } = props;
  const [selected, setSelected] = useState<Tab>("ticketera");
  const hasRrpps = rrpps.length > 0;
  const tab: Tab = hasRrpps ? selected : "ticketera";
  const tabs: { id: Tab; label: string }[] = [
    { id: "ticketera", label: "Ticketera" },
    { id: "rrpp", label: `RRPP · ${rrpps.length}` },
  ];

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title="Entradas"
      closeLabel="Cerrar"
      // Fijo abajo: con muchos lotes el botón quedaba fuera de la vista.
      footer={
        tab === "ticketera" && (
          <button
            type="button"
            onClick={onGoToTicketera}
            className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-accent text-[16px] font-bold text-[#0A0A0D] transition-transform active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Ir a la ticketera
            <ArrowUpRight className="size-[15px]" strokeWidth={2.4} aria-hidden="true" />
          </button>
        )
      }
    >
      <div className="flex flex-col px-3 pb-3">
        <div className="flex items-center gap-3">
          <span className="relative size-11 shrink-0 overflow-hidden rounded-[10px] bg-[#16161A]">
            {flyer && <Image src={flyer} alt="" fill sizes="44px" className="object-cover" />}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="font-display truncate text-[14px] leading-tight text-[#F5F5F7]">{title}</span>
            <span className="truncate text-[13px] text-[#8E8E93]">{subtitle}</span>
          </span>
        </div>

        {hasRrpps && (
          <div role="tablist" aria-label="Dónde comprar" className="view-switch mt-3.5 flex !h-[34px] !rounded-[10px]">
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={tabId(id)}
                aria-selected={tab === id}
                aria-controls={panelId}
                onClick={() => setSelected(id)}
                className={cn(
                  "view-switch__option relative flex-1 text-[13px] font-semibold tabular-nums before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-[''] focus-visible:outline-2 focus-visible:outline-accent",
                  tab !== id && "text-[#8E8E93]",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div
          id={panelId}
          role={hasRrpps ? "tabpanel" : undefined}
          aria-labelledby={hasRrpps ? tabId(tab) : undefined}
          className={cn("mt-2.5 flex flex-col", hasRrpps && (tab === "ticketera" ? "min-h-[270px]" : "min-h-[340px]"))}
        >
          {tab === "ticketera" ? <TicketeraPanel {...props} /> : <RrppPanel {...props} />}
        </div>
      </div>
    </GlassSheet>
  );
}

function TicketeraPanel({ tiers }: EventTicketsSheetProps) {
  return (
    <>
      {tiers == null || tiers.length === 0 ? (
        <p className="m-0 py-5 text-[15px] leading-snug text-[#8E8E93]">
          {tiers == null
            ? "Todavía no hay información de entradas oficiales para este evento."
            : "Estamos buscando las entradas oficiales de este evento."}
        </p>
      ) : (
        // Solo informativo: la compra se hace en la ticketera, así que los lotes no se eligen.
        <ul aria-label="Lotes de entradas" className="m-0 list-none p-0">
          {tiers.map((tier) => {
            const soldOut = tier.status === "sold_out";
            return (
              <li key={tier.id} className={cn("event-row flex min-h-[58px] items-center gap-3 px-0.5 py-2", soldOut && "opacity-45")}>
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="text-[15px] font-semibold leading-tight text-[#F5F5F7]">{tier.name}</span>
                  <span className={cn("font-display text-[9px] tracking-[0.04em]", soldOut ? "text-[#8E8E93]" : "text-accent")}>
                    {tier.statusLabel}
                  </span>
                </span>
                {tier.priceLabel && (
                  <span className={cn("shrink-0 text-[16px] font-bold tabular-nums", soldOut ? "text-[#F5F5F7] line-through" : "text-accent")}>
                    {tier.priceLabel}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-auto pt-3.5">
        <Note>La compra se hace en la ticketera oficial. Root no vende entradas ni cobra comisión.</Note>
      </div>
    </>
  );
}

function RrppPanel({ rrpps, ticketUrl, eventId, signupHref, onOpenRrpp }: EventTicketsSheetProps) {
  return (
    <>
      <RrppList rrpps={rrpps} ticketUrl={ticketUrl} eventId={eventId} variant="solid" onOpen={onOpenRrpp} />
      <div className="pt-3.5">
        <Note>Cada RRPP tiene su propio link de venta. Si tenés dudas con entradas o listas, escribile antes de comprar.</Note>
      </div>
      <div className="mt-auto pt-5">
        <Link
          href={signupHref}
          className="flex h-14 items-center gap-2.5 rounded-[18px] bg-accent/[0.06] px-4 shadow-[inset_0_0_0_0.5px_rgba(212,255,0,0.35)] transition-colors hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[14px] font-semibold text-[#F5F5F7]">¿Sos RRPP de esta fiesta?</span>
            <span className="truncate text-[12.5px] text-[#8E8E93]">Sumá tu link de venta</span>
          </span>
          <span className="text-[14px] font-semibold text-accent">Sumarme</span>
          <ChevronRight className="size-3.5 shrink-0 text-[#8E8E93]" aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
