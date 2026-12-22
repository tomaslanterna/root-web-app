"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { PanelRow } from "./DetailBits";

const RULES = [
  { name: "Ingreso", text: "mayores de 18 con documento físico vigente." },
  { name: "Tolerancia cero", text: "no se tolera acoso, discriminación ni violencia. El consentimiento es indiscutible." },
  { name: "Cuidado en pista", text: "si alguien necesita asistencia o agua, avisá al personal del club." },
  { name: "Teléfonos", text: "flashes apagados y respeto por la privacidad de las personas." },
];

/** Fila de ingreso del panel de información; abre la hoja con todas las reglas. */
export function EventRulesRow() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PanelRow
        icon={ShieldCheck}
        title="Mayores de 18"
        detail="Con documento físico · Ver las reglas"
        onClick={() => setOpen(true)}
        opensDialog
      />
      <GlassSheet open={open} onClose={() => setOpen(false)} title="Reglas" closeLabel="Cerrar">
        <ul className="m-0 list-none px-3 pb-3">
          {RULES.map((rule) => (
            <li key={rule.name} className="event-row py-3.5 text-[15px] leading-normal text-[#AEAEB2]">
              <strong className="font-semibold text-[#F5F5F7]">{rule.name}:</strong> {rule.text}
            </li>
          ))}
        </ul>
      </GlassSheet>
    </>
  );
}
