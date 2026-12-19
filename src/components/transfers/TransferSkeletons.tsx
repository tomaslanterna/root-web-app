import { cn } from "@/lib/utils";
import { ChatMessagesSkeleton } from "@/components/chat/ChatSkeletons";

/** Lista de transfers: misma tarjeta que la real (imagen 72, título/fecha/vendedor y precio con estado). */
export function TransferListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-label="Cargando transfers" className={cn("flex flex-col gap-3", className)}>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex gap-3 p-3 rounded-card bg-surface border border-line animate-pulse select-none"
        >
          <div className="size-[72px] shrink-0 rounded-xl bg-surface-2" />
          <div className="flex-1 min-w-0 flex flex-col gap-2 py-0.5">
            <div className="h-4 rounded bg-surface-2" style={{ width: `${55 + ((i * 15) % 30)}%` }} />
            <div className="h-3 w-1/3 rounded bg-surface-2" />
            <div className="h-3 w-2/5 rounded bg-surface-2/60" />
          </div>
          <div className="shrink-0 flex flex-col items-end justify-between">
            <div className="h-4 w-16 rounded bg-surface-2" />
            <div className="h-6 w-20 rounded-full bg-surface-2/60" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Detalle de una transferencia: encabezado con volver y título, resumen, contraparte y mensajes (como la pantalla real). */
export function TransferDealSkeleton() {
  return (
    <div role="status" aria-label="Cargando transferencia" className="flex flex-col h-[100dvh] bg-bg text-ink">
      <header className="shrink-0 bg-bg border-b border-line animate-pulse" aria-hidden="true">
        <div className="w-full max-w-2xl mx-auto px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="size-11 shrink-0 rounded-control bg-surface border border-line" />
            <div className="h-6 w-40 rounded bg-surface-2" />
          </div>
          <div className="rounded-card bg-surface border border-line p-3.5 flex items-center justify-between gap-3">
            <div className="flex flex-col gap-2">
              <div className="h-4 w-36 rounded bg-surface-2" />
              <div className="h-3 w-24 rounded bg-surface-2/60" />
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="h-2.5 w-12 rounded bg-surface-2/60" />
              <div className="h-4 w-16 rounded bg-surface-2" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-3 w-8 rounded bg-surface-2/60" />
            <div className="h-8 w-32 rounded-full bg-surface border border-line" />
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-hidden">
        <div className="w-full max-w-2xl mx-auto px-4 py-4">
          <ChatMessagesSkeleton />
        </div>
      </div>
    </div>
  );
}
