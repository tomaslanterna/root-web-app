import "./event-detail.css";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Etiqueta lima de sección, igual que las de la home. */
export function SectionLabel({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("m-0 font-display text-[12px] leading-none tracking-[0.02em] text-accent", className)}>
      {children}
    </h2>
  );
}

interface CalloutProps {
  title: string;
  detail?: string;
  /** Botón de la derecha. */
  children: ReactNode;
}

/** Una invitación en letra grande con su botón ("Armá la primera crew"). Sin caja ni ícono: manda la tipografía. */
export function Callout({ title, detail, children }: CalloutProps) {
  return (
    <div className="mt-3 flex items-center justify-between gap-4">
      <span className="flex min-w-0 flex-col gap-1.5">
        <span className="font-display text-[20px] leading-[1.1] text-[#F5F5F7]">{title}</span>
        {detail && <span className="text-[14px] leading-snug text-[#8E8E93]">{detail}</span>}
      </span>
      {children}
    </div>
  );
}

/** Contenido de un botón redondo de 44px dentro de `.glass`. */
export const glassRoundInner =
  "relative flex size-11 items-center justify-center rounded-full text-accent focus-visible:outline-2 focus-visible:outline-accent";

/** Contenido de una pastilla `.glass` de 32px; el área táctil llega a 44px. Va en el `a`/`button` hijo del vidrio. */
export const glassPillInner =
  "relative flex h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[#F5F5F7] before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent";

/** Lugar reservado de una sección (etiqueta y filas) mientras llega el detalle. */
export function SectionSkeleton({ rows = 1, rowHeight = 64, className }: { rows?: number; rowHeight?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col", className)}>
      <span className="h-3 w-28 rounded bg-white/10 motion-safe:animate-pulse" />
      <div className="mt-2">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="event-row flex items-center justify-between" style={{ height: rowHeight }}>
            <span className="h-3.5 w-40 rounded bg-white/[0.06] motion-safe:animate-pulse" />
            <span className="h-8 w-20 rounded-full bg-white/[0.06] motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
