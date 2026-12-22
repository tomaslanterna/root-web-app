"use client";

import { useEffect } from "react";
import { watchAppVisibility } from "@/lib/appVisibility";
import { setFinderKeepAwake } from "@/lib/rootFinder";

/**
 * Mantiene la pantalla prendida mientras `enabled` (buscar a la crew: Localizar abierto o alguien te está buscando).
 * Si la pantalla se apaga sola, iOS suspende UWB y se corta la señal con quien ya estaba conectado.
 *
 * Dos caminos, porque no se sabe cuál anda en cada build: el wake lock de la web (`navigator.wakeLock`, se suelta solo
 * al pasar a segundo plano y se vuelve a pedir al volver) y, en la app de iOS, `isIdleTimerDisabled` por el plugin
 * `RootFinder` (builds desde el 22/12; en los anteriores la llamada falla sin hacer nada).
 */
export function useKeepScreenAwake(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof navigator === "undefined") return;
    let disposed = false;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => {
      void setFinderKeepAwake(true);
      if (lock && !lock.released) return;
      try {
        const next = (await navigator.wakeLock?.request("screen")) ?? null;
        if (disposed) void next?.release().catch(() => undefined);
        else lock = next;
      } catch {
        // Sin soporte, sin permiso o con la página oculta: queda el del nativo.
      }
    };
    void acquire();
    const stop = watchAppVisibility((visible) => {
      if (visible) void acquire();
    });
    return () => {
      disposed = true;
      stop();
      void lock?.release().catch(() => undefined);
      lock = null;
      void setFinderKeepAwake(false);
    };
  }, [enabled]);
}
