import Link from "next/link";
import { SearchX, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/Button";

const softButton =
  "h-11 px-4 rounded-control bg-surface-2 border border-line-strong text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#23272D] transition-colors focus-visible:outline-2 focus-visible:outline-accent";

interface ErrorStateProps {
  /** "network": no hubo respuesta o falló el servidor (se ofrece reintentar). "not_found": el backend dijo que no existe. */
  kind: "network" | "not_found";
  /** Título para "not_found" (por ejemplo "No encontramos este evento"). */
  notFoundTitle: string;
  notFoundText?: string;
  onRetry?: () => void;
  /** Botón secundario: un link o una acción. */
  backLabel?: string;
  backHref?: string;
  onBack?: () => void;
}

/** Pantalla completa para cuando algo no cargó: distingue "sin conexión" de "no existe". */
export function ErrorState({ kind, notFoundTitle, notFoundText, onRetry, backLabel = "Volver", backHref, onBack }: ErrorStateProps) {
  const isNetwork = kind === "network";
  const Icon = isNetwork ? WifiOff : SearchX;
  return (
    <div role="alert" className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-bg p-6 pb-28 text-center text-ink">
      <span className="size-14 rounded-full bg-surface-2 flex items-center justify-center">
        <Icon className="size-6 text-ink-2" aria-hidden="true" />
      </span>
      <p className="m-0 text-lg font-semibold">{isNetwork ? "No pudimos cargar esto" : notFoundTitle}</p>
      {(isNetwork || notFoundText) && (
        <p className="m-0 max-w-xs text-sm text-ink-2">
          {isNetwork ? "Revisá tu conexión y probá de nuevo." : notFoundText}
        </p>
      )}
      <div className="flex gap-2">
        {backHref ? (
          <Link href={backHref} className={softButton}>{backLabel}</Link>
        ) : onBack ? (
          <button type="button" onClick={onBack} className={softButton}>{backLabel}</button>
        ) : null}
        {isNetwork && onRetry && <Button size="sm" onClick={onRetry}>Reintentar</Button>}
      </div>
    </div>
  );
}
