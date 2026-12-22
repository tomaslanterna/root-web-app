"use client";

import "./event-detail.css";
import { useState } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { FlyerColor } from "@/components/events/EventFlyer";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./DetailBits";

const RULES = [
  { name: "Ingreso", text: "mayores de 18 con documento físico vigente." },
  { name: "Tolerancia cero", text: "no se tolera acoso, discriminación ni violencia. El consentimiento es indiscutible." },
  { name: "Cuidado en pista", text: "si alguien necesita asistencia o agua, avisá al personal del club." },
  { name: "Teléfonos", text: "flashes apagados y respeto por la privacidad de las personas." },
];

interface PartyTicketProps {
  /** "Domingo", "27", "dic". null si la fecha no se entiende: se muestra `rawDate`. */
  day: { weekday: string; day: string; month: string } | null;
  rawDate: string;
  /** Hora de puertas, "16:00". */
  start: string | null;
  place: string;
  mapsUrl: string;
  /** Cómo se consiguen las entradas; null si el organizador no cargó nada (la columna no sale). */
  tickets: string | null;
  /** Da el color que se ve a través del vidrio. null si no cargó. */
  flyer: string | null;
  className?: string;
}

const caption = "block font-display text-[10px] leading-[1.2] tracking-[0.04em] text-[#AEAEB2]";
const value = "mt-0.5 block truncate text-[15px] font-semibold leading-[1.3] text-[#F5F5F7]";
const topCaption = "font-display text-[11px] leading-[1.2] tracking-[0.04em] text-accent";
/** El toque llega a 44px sin agrandar lo que se ve. */
const touch = "relative before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent";

/**
 * LA FIESTA: los datos para ir, en un pase de vidrio estilo Apple Wallet (Emil, 22/12, `PROMPT-la-fiesta.md`). root no
 * vende entradas: sin QR, sin código de barras y sin "admite 1", para que nadie lo tome por una.
 */
export function PartyTicket({ day, rawDate, start, place, mapsUrl, tickets, flyer, className }: PartyTicketProps) {
  const [rulesOpen, setRulesOpen] = useState(false);
  return (
    <section aria-labelledby="event-party" className={className}>
      <SectionLabel id="event-party">La fiesta</SectionLabel>
      <div className="party-ticket mt-3">
        <div aria-hidden="true" className="party-ticket__light">
          {flyer && (
            <div className="party-ticket__flyer">
              <FlyerColor src={flyer} />
            </div>
          )}
        </div>
        <div aria-hidden="true" className="party-ticket__glass" />
        <div className="relative flex h-[132px] justify-between gap-3 px-[22px] pt-[22px]">
          {day ? (
            <div className="min-w-0">
              <div className={topCaption}>{day.weekday}</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="party-ticket__big font-display">{day.day}</span>
                <span className="text-[18px] text-[#AEAEB2]">{day.month}</span>
              </div>
            </div>
          ) : (
            <div className="min-w-0">
              <div className={topCaption}>Fecha</div>
              <div className="mt-1.5 line-clamp-3 text-[18px] font-semibold leading-snug text-[#F5F5F7]">{rawDate}</div>
            </div>
          )}
          {start && (
            <div className="shrink-0 text-right">
              <div className={topCaption}>Puertas</div>
              <div className="party-ticket__big mt-1.5 font-display tabular-nums">{start}</div>
              <div className="mt-1.5 text-[12px] leading-[1.3] text-[#AEAEB2]">Puede cambiar</div>
            </div>
          )}
        </div>
        <div aria-hidden="true" className="party-ticket__perforation" />
        <div className="relative flex flex-col gap-3.5 px-[22px] pb-3.5 pt-[18px]">
          {place && (
            <div className="flex h-10 items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <span className={caption}>Lugar</span>
                <span title={place} className={value}>{place}</span>
              </div>
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${place}, abrir en Maps`}
                className={cn("flex h-[30px] shrink-0 items-center rounded-full bg-accent/[0.14] px-3 text-[13px] font-semibold text-accent", touch)}
              >
                Mapa ↗
              </a>
            </div>
          )}
          <div className="flex items-end gap-[18px]">
            <div className="shrink-0">
              <span className={caption}>Ingreso</span>
              <span className={value}>+18 · DNI</span>
            </div>
            {tickets && (
              <div className="min-w-0">
                <span className={caption}>Entradas</span>
                <span className={value}>{tickets}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              aria-haspopup="dialog"
              className={cn("ml-auto shrink-0 rounded text-[13px] font-semibold leading-[1.5] text-accent", touch)}
            >
              Reglas
            </button>
          </div>
        </div>
      </div>

      <GlassSheet open={rulesOpen} onClose={() => setRulesOpen(false)} title="Reglas" closeLabel="Cerrar">
        <ul className="m-0 list-none px-3 pb-3">
          {RULES.map((rule) => (
            <li key={rule.name} className="event-row py-3.5 text-[15px] leading-normal text-[#AEAEB2]">
              <strong className="font-semibold text-[#F5F5F7]">{rule.name}:</strong> {rule.text}
            </li>
          ))}
        </ul>
      </GlassSheet>
    </section>
  );
}
