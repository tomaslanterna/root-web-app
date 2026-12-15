"use client";

import "./home.css";
import { CalendarDays, LayoutGrid, List, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { EventsView } from "@/lib/eventDays";

const OPTIONS: { id: EventsView; label: string; icon: LucideIcon }[] = [
  { id: "grid", label: "Afiches", icon: LayoutGrid },
  { id: "list", label: "Agenda", icon: List },
  { id: "calendar", label: "Calendario", icon: CalendarDays },
];

/** Control segmentado de la home: solo la opción activa muestra su nombre. */
export function ViewSwitch({ value, onChange, className }: { value: EventsView; onChange: (view: EventsView) => void; className?: string }) {
  return (
    <div role="radiogroup" aria-label="Vista" className={cn("view-switch flex items-stretch shrink-0", className)}>
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const active = value === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={label}
            onClick={() => onChange(id)}
            // El alto visible es 30px; el área táctil se agranda hacia arriba y abajo sin mover nada.
            className={cn(
              "view-switch__option relative flex items-center justify-center gap-1.5 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-accent",
              "before:absolute before:-inset-y-[7px] before:inset-x-0 before:content-['']",
              active ? "px-2.5" : "w-9 text-[#8E8E93] hover:text-[#F5F5F7]",
            )}
          >
            <Icon className="size-[15px] shrink-0" strokeWidth={2} aria-hidden="true" />
            {active && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Encabezado de un día: "HOY Vie 11 dic" (etiqueta en lima, fecha en gris). */
export function DayHeader({ label, detail, id }: { label: string; detail: string; id?: string }) {
  return (
    <h2 id={id} className="m-0 flex items-baseline gap-2.5 min-w-0">
      <span className="font-display text-[12px] tracking-[0.02em] text-accent shrink-0">{label}</span>
      {detail && <span className="text-[14px] text-[#8E8E93] truncate">{detail}</span>}
    </h2>
  );
}
