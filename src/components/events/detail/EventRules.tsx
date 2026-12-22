"use client";

import { useState } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";

const RULES = [
  { name: "Ingreso", text: "mayores de 18 con documento físico vigente." },
  { name: "Tolerancia cero", text: "no se tolera acoso, discriminación ni violencia. El consentimiento es indiscutible." },
  { name: "Cuidado en pista", text: "si alguien necesita asistencia o agua, avisá al personal del club." },
  { name: "Teléfonos", text: "flashes apagados y respeto por la privacidad de las personas." },
];

/** "+18" en grande, qué llevar y las reglas, que se abren en su hoja. */
export function EventEntryRules({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <div className="flex items-center gap-4">
        <span className="shrink-0 font-display text-[28px] leading-none text-[#F5F5F7]">+18</span>
        <p className="m-0 min-w-0 flex-1 text-[15px] leading-snug text-[#AEAEB2]">Llevá tu documento físico.</p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className="h-11 shrink-0 rounded text-[15px] font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          Ver reglas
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
    </div>
  );
}
