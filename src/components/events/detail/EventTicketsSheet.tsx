"use client";

import "./event-detail.css";
import "@/components/events/home/home.css";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, Info, X } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { FlyerColor } from "@/components/events/EventFlyer";
import { RrppList } from "@/components/events/EventRRPPsSection";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./DetailBits";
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
    <p className="liquid m-0 flex gap-2.5 rounded-[18px] px-4 py-3 text-[12.5px] leading-[1.45] text-[#D1D1D6]">
      <Info className="mt-px size-[15px] shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * Hoja "Entradas": lotes de la ticketera oficial y RRPP que venden con su link. Mismo vidrio que el pase de La fiesta
 * (Emil, 22/12): flota separada de los bordes como las hojas de iOS 26 y toma el color del flyer.
 */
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
      className="tickets-sheet"
      backdrop={
        <div aria-hidden="true" className="tickets-sheet__light">
          {flyer && (
            <div className="tickets-sheet__flyer">
              <FlyerColor src={flyer} />
            </div>
          )}
        </div>
      }
      header={
        <div className="flex items-center gap-3 pb-2 pl-1 pt-3.5">
          <span className="relative size-12 shrink-0 overflow-hidden rounded-[12px] bg-[#16161A] shadow-[0_0_0_0.5px_rgba(255,255,255,0.2)]">
            {flyer && <Image src={flyer} alt="" fill sizes="48px" className="object-cover" />}
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-display truncate text-[14px] leading-tight text-[#F5F5F7]">{title}</span>
            <span className="truncate text-[13px] leading-tight text-[#AEAEB2]">{subtitle}</span>
          </span>
          <div className="glass size-10 shrink-0 rounded-full">
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="relative flex size-full items-center justify-center rounded-full text-[#F5F5F7] before:absolute before:-inset-1 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X className="size-[18px]" aria-hidden="true" />
            </button>
          </div>
        </div>
      }
      // Fijo abajo: con muchos lotes el botón quedaba fuera de la vista.
      footer={
        tab === "ticketera" && (
          <button
            type="button"
            onClick={onGoToTicketera}
            className="flex h-[54px] w-full items-center justify-center gap-2 rounded-full liquid liquid--accent text-[16px] font-bold text-[#0A0A0D] transition-transform active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Ir a la ticketera
            <ArrowUpRight className="size-[15px]" strokeWidth={2.4} aria-hidden="true" />
          </button>
        )
      }
    >
      <div className="flex flex-col px-2 pb-2">
        <SectionLabel className="px-1">Entradas</SectionLabel>

        {hasRrpps && (
          <div role="tablist" aria-label="Dónde comprar" className="view-switch tickets-switch liquid mt-3 flex">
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
                  tab !== id && "text-[#C7C7CC]",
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
          className={cn("mt-3 flex flex-col", hasRrpps && (tab === "ticketera" ? "min-h-[270px]" : "min-h-[340px]"))}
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
        <p className="m-0 py-5 text-[15px] leading-snug text-[#C7C7CC]">
          {tiers == null
            ? "Todavía no hay información de entradas oficiales para este evento."
            : "Estamos buscando las entradas oficiales de este evento."}
        </p>
      ) : (
        // Solo informativo: la compra se hace en la ticketera, así que los lotes no se eligen.
        <ul aria-label="Lotes de entradas" className="m-0 flex list-none flex-col gap-2 p-0">
          {tiers.map((tier) => {
            const soldOut = tier.status === "sold_out";
            // "A la venta" va solo donde no hay precio: repetido en cada fila no decía nada.
            const note = soldOut || tier.status === "limited" ? tier.statusLabel : null;
            return (
              <li key={tier.id} className={cn("tier-ticket", soldOut && "opacity-55")}>
                <div aria-hidden="true" className="tier-ticket__glass liquid" />
                <span className="relative flex min-w-0 flex-col gap-1 py-3 pl-[18px] pr-3">
                  <span className="text-[15px] font-semibold leading-tight text-[#F5F5F7]">{tier.name}</span>
                  {note && (
                    <span className={cn("font-display text-[10px] leading-tight tracking-[0.04em]", soldOut ? "text-[#D1D1D6]" : "text-accent")}>
                      {note}
                    </span>
                  )}
                </span>
                <span className="relative px-2 text-center">
                  {tier.priceLabel ? (
                    <span className={cn("whitespace-nowrap font-display text-[16px] tabular-nums text-[#F5F5F7]", soldOut && "line-through")}>
                      {tier.priceLabel}
                    </span>
                  ) : (
                    !note && <span className="text-[13px] font-medium text-[#D1D1D6]">{tier.statusLabel}</span>
                  )}
                </span>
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
      <div className="liquid rounded-[22px] px-3.5 py-0.5">
        <RrppList rrpps={rrpps} ticketUrl={ticketUrl} eventId={eventId} variant="solid" onOpen={onOpenRrpp} />
      </div>
      <div className="pt-3.5">
        <Note>Cada RRPP tiene su propio link de venta. Si tenés dudas con entradas o listas, escribile antes de comprar.</Note>
      </div>
      <div className="mt-auto pt-5">
        <Link
          href={signupHref}
          className="flex h-14 items-center liquid gap-2.5 rounded-[18px] px-4 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[14px] font-semibold text-[#F5F5F7]">¿Sos RRPP de esta fiesta?</span>
            <span className="truncate text-[12.5px] text-[#C7C7CC]">Sumá tu link de venta</span>
          </span>
          <span className="text-[14px] font-semibold text-accent">Sumarme</span>
          <ChevronRight className="size-3.5 shrink-0 text-[#C7C7CC]" aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}
