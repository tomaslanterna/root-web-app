"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { AutoShareSwitch } from "@/components/match/finder/AutoShareSwitch";
import type { CrewFinderView } from "@/hooks/useCrewFinder";

interface FinderShareSheetProps {
  open: boolean;
  onClose: () => void;
  finder: CrewFinderView;
}

/**
 * "Estás compartiendo": lo que se abre con la píldora "Compartiendo". Dice la verdad de qué se comparte (solo tu crew,
 * solo quienes también comparten, hasta 30 min después; en segundo plano solo con "Compartir en las fiestas", durante
 * la fiesta y en iPhone) y junta el interruptor "Compartir en las fiestas" y "Dejar de compartir", que antes iban al
 * pie de la página.
 */
export function FinderShareSheet({ open, onClose, finder }: FinderShareSheetProps) {
  const truth = finder.autoShare
    ? "Tu crew te ve con esta pantalla abierta y, en una fiesta con «voy», desde que abrís root hasta 1 h después del fin (en iPhone, también con el teléfono bloqueado, con el indicador azul de iOS). Tu última ubicación se ve 30 minutos más. Solo quienes también comparten."
    : "Tu crew te ve mientras esta pantalla está abierta y hasta 30 minutos después. Solo quienes también comparten. Nunca en segundo plano.";
  return (
    <GlassSheet open={open} onClose={onClose} title="Tu ubicación" bareHeader>
      <div className="flex flex-col gap-[18px] px-3 pb-2 pt-1">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent/[0.12]">
            <span className={finder.myFix ? "size-3 rounded-full bg-accent shadow-[0_0_0_5px_rgba(212,255,0,0.2)]" : "size-3 rounded-full bg-ink-3"} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[20px] font-bold leading-tight">Estás compartiendo</span>
            <span className="text-[14px] text-ink-2">con tu crew</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink focus-visible:outline-2 focus-visible:outline-accent"
          >
            <X className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
        <p className="m-0 text-[15px] leading-normal text-ink">{truth}</p>
        <div className="rounded-card bg-surface-2 px-4 py-3.5">
          <AutoShareSwitch variant="plain" enabled={finder.autoShare} saving={finder.isSavingAutoShare} onChange={finder.setAutoShare} />
        </div>
        <Button
          variant="danger"
          size="full"
          className="h-[52px] text-[16px]"
          onClick={() => void finder.stopSharing()}
          disabled={finder.isStopping || finder.isSavingAutoShare}
        >
          Dejar de compartir mi ubicación
        </Button>
      </div>
    </GlassSheet>
  );
}
