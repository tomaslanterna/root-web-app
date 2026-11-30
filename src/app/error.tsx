"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/Button";

/**
 * Si una pantalla se rompe, se ve esto en lugar de la pantalla en inglés de Next ("This page couldn't load").
 * La barra de abajo sigue visible, así que siempre hay a dónde ir.
 */
export default function RouteError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-bg p-6 pb-28 text-center text-ink">
      <span className="size-14 rounded-full bg-surface-2 flex items-center justify-center">
        <RotateCw className="size-6 text-ink-2" aria-hidden="true" />
      </span>
      <p className="m-0 text-lg font-semibold">Algo salió mal</p>
      <p className="m-0 max-w-xs text-sm text-ink-2">No pudimos mostrar esta pantalla. Probá de nuevo; si sigue pasando, avisanos desde Soporte.</p>
      <div className="flex gap-2">
        <Link href="/events" className="h-11 px-4 rounded-control bg-surface-2 border border-line-strong text-sm font-semibold inline-flex items-center justify-center hover:bg-[#23272D] transition-colors">
          Ir a eventos
        </Link>
        <Button size="sm" onClick={() => unstable_retry()}>Reintentar</Button>
      </div>
    </div>
  );
}
