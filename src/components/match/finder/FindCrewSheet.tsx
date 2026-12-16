"use client";

import React from "react";
import { ChevronRight } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import type { FindCrewChoice } from "@/lib/findMyCrew";

interface FindCrewSheetProps {
  open: boolean;
  onClose: () => void;
  choices: FindCrewChoice[];
  onChoose: (crewId: string) => void;
  /** Qué mostrar si no hay crews para buscar. */
  empty?: React.ReactNode;
}

/** Hoja "¿A qué crew buscás?": la usan el botón de la fiesta en la home y el radar de la tab Crews. */
export function FindCrewSheet({ open, onClose, choices, onChoose, empty }: FindCrewSheetProps) {
  return (
    <GlassSheet open={open} onClose={onClose} title="¿A qué crew buscás?">
      {choices.length === 0 ? (
        <div className="pb-2">{empty}</div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0 pb-2">
          {choices.map((crew) => (
            <li key={crew.id}>
              <button
                type="button"
                onClick={() => onChoose(crew.id)}
                className="flex w-full items-center justify-between gap-3 rounded-card border border-line bg-surface-2 px-4 py-3.5 text-left active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-accent"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ink">{crew.name}</span>
                  {crew.forEvent ? (
                    <span className="block text-xs text-accent">En esta fiesta</span>
                  ) : crew.detail ? (
                    <span className="block truncate text-xs text-ink-2">{crew.detail}</span>
                  ) : null}
                </span>
                <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </GlassSheet>
  );
}
