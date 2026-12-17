"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface AutoShareSwitchProps {
  enabled: boolean;
  saving: boolean;
  onChange: (enabled: boolean) => Promise<void>;
  className?: string;
}

/**
 * "Compartir en las fiestas": se activa antes de salir, así en la fiesta nadie tiene que sacar el celular para
 * aceptar nada. Ver `src/lib/crewFinderAutoShare.ts`.
 */
export function AutoShareSwitch({ enabled, saving, onChange, className }: AutoShareSwitchProps) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("flex items-center gap-3 rounded-card border border-line bg-surface p-3.5", className)}>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span id="finder-auto-share-label" className="text-[15px] font-semibold">
          Compartir en las fiestas
        </span>
        <span className="text-[13px] leading-snug text-ink-2">
          {enabled
            ? "Cuando abras root en una fiesta con “voy” (desde 2 h antes), tus crews te ven sin entrar acá. Apagarlo saca solo esta crew."
            : "Activalo antes de salir: en la fiesta, con solo abrir root tus crews te ven."}
        </span>
        {failed && (
          <span role="alert" className="text-[13px] text-rose-400">
            No se pudo guardar el cambio.
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-labelledby="finder-auto-share-label"
        disabled={saving}
        onClick={() => {
          setFailed(false);
          onChange(!enabled).catch(() => setFailed(true));
        }}
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          enabled ? "bg-accent" : "border border-line-strong bg-surface-2",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1/2 size-5 -translate-y-1/2 rounded-full transition-[left,background-color] duration-200",
            enabled ? "left-[26px] bg-on-accent" : "left-1 bg-ink-2",
          )}
        />
      </button>
    </div>
  );
}
