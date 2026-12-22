import "./event-detail.css";
import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Etiqueta lima de sección, igual que las de la home. */
export function SectionLabel({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("m-0 font-display text-[12px] leading-none tracking-[0.02em] text-accent", className)}>
      {children}
    </h2>
  );
}

/** Panel que agrupa las filas de una sección, como la ficha de un evento en una ticketera. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("event-panel mt-3", className)}>{children}</div>;
}

interface PanelRowProps {
  icon: LucideIcon;
  title: ReactNode;
  detail?: ReactNode;
  /** Texto lima a la derecha ("Cómo llegar"). Sin él, las filas que se tocan llevan una flecha. */
  action?: string;
  /** Contenido propio a la derecha (un botón de vidrio). La fila en sí no se toca. */
  trailing?: ReactNode;
  href?: string;
  onClick?: () => void;
  /** La fila abre una hoja. */
  opensDialog?: boolean;
}

/** Fila de un panel: ícono, dato principal y detalle en gris. Con `href` u `onClick` se toca entera. */
export function PanelRow({ icon: Icon, title, detail, action, trailing, href, onClick, opensDialog }: PanelRowProps) {
  const content = (
    <>
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-white/[0.07] text-accent">
        <Icon className="size-[17px]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold leading-snug text-[#F5F5F7] [overflow-wrap:anywhere]">{title}</span>
        {detail && <span className="text-[13px] leading-snug text-[#8E8E93]">{detail}</span>}
      </span>
      {trailing}
      {action && <span className="shrink-0 text-[13px] font-semibold text-accent">{action}</span>}
      {!action && (href || onClick) && <ChevronRight className="size-4 shrink-0 text-[#8E8E93]" aria-hidden="true" />}
    </>
  );
  const row = "event-row flex min-h-[64px] w-full items-center gap-3 px-3.5 py-2.5 text-left";
  const tappable = "transition-colors active:bg-white/[0.05] motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={cn(row, tappable)}>{content}</a>;
  if (onClick) return <button type="button" onClick={onClick} aria-haspopup={opensDialog ? "dialog" : undefined} className={cn(row, tappable)}>{content}</button>;
  return <div className={row}>{content}</div>;
}

/** Contenido de una pastilla `.glass` de 32px; el área táctil llega a 44px. Va en el `a`/`button` hijo del vidrio. */
export const glassPillInner =
  "relative flex h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-[#F5F5F7] before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent";

/** Lugar reservado de una sección (etiqueta y filas) mientras llega el detalle. */
export function SectionSkeleton({ rows = 1, rowHeight = 64, className }: { rows?: number; rowHeight?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("flex flex-col", className)}>
      <span className="h-3 w-28 rounded bg-white/10 motion-safe:animate-pulse" />
      <div className="event-panel mt-3">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="event-row flex items-center justify-between px-3.5" style={{ height: rowHeight }}>
            <span className="h-3.5 w-40 rounded bg-white/[0.06] motion-safe:animate-pulse" />
            <span className="h-8 w-20 rounded-full bg-white/[0.06] motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}
