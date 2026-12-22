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

/** Fila fina de "La fiesta": dato en gris a la izquierda, valor a la derecha. */
export function InfoRow({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="event-row min-h-[46px] py-2 flex items-center justify-between gap-5">
      <dt className="shrink-0 text-[15px] text-[#8E8E93]">{label}</dt>
      <dd className="m-0 min-w-0 flex flex-col items-end gap-0.5 text-right text-[15px] font-medium text-[#F5F5F7]">
        <span className="min-w-0 max-w-full flex items-center justify-end gap-2">{children}</span>
        {note && <span className="text-[12px] font-normal text-[#8E8E93]">{note}</span>}
      </dd>
    </div>
  );
}

/** Contenido de una pastilla `.glass` de 32px; el área táctil llega a 44px. Va en el `a`/`button` hijo del vidrio. */
export const glassPillInner =
  "relative flex h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[#F5F5F7] before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent";

/** Lugar reservado de una sección (etiqueta y filas) mientras llega el detalle. */
export function SectionSkeleton({ rows = 1, rowHeight = 46, className }: { rows?: number; rowHeight?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col gap-1.5", className)}>
      <span className="h-3 w-28 rounded bg-white/10 motion-safe:animate-pulse" />
      <div>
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
