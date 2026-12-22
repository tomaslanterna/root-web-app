"use client";

import { useState } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { SectionLabel } from "./DetailBits";

const RULES = [
  { name: "Tolerancia cero", text: "no se tolera acoso, discriminación ni violencia. El consentimiento es indiscutible." },
  { name: "Cuidado en pista", text: "si alguien necesita asistencia o agua, avisá al personal del club." },
  { name: "Teléfonos", text: "flashes apagados y respeto por la privacidad de las personas." },
  { name: "Ingreso", text: "mayores de 18 con documento físico vigente." },
];

/** Las dos primeras reglas en una línea y "Ver todas", que abre la hoja completa. */
export function EventRules({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-labelledby="event-rules" className={className}>
      <SectionLabel id="event-rules">Reglas</SectionLabel>
      <div className="mt-1 flex min-h-[46px] items-center justify-between gap-4">
        <p className="m-0 min-w-0 truncate text-[15px] text-[#8E8E93]">{RULES.slice(0, 2).map((rule) => rule.name).join(" · ")}</p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="h-11 shrink-0 rounded text-[13px] font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          Ver todas
        </button>
      </div>
      <GlassSheet open={open} onClose={() => setOpen(false)} title="Reglas" closeLabel="Cerrar">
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
