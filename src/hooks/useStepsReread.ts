"use client";

import { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "@/context/AuthContext";
import { useDanceContext } from "@/context/DanceContext";
import { useMutation } from "@/hooks/useMutation";
import type { RereadResult } from "@/hooks/usePostEventCatchUp";
import { planPostEventCatchUp, type CatchUpQuery } from "@/lib/nativeLiveStatus";
import { loadCatchUpHint } from "@/lib/nativeSession";
import { fetchPendingCatchUps } from "@/services/presence";

/**
 * "Volver a leer de Salud" (Dance Stats): las fiestas de los últimos 90 días que se pueden releer, con el horario que se
 * cuenta en cada una, y la lectura a pedido. En la web no hay sensor: `windows` queda vacío y no se muestra nada.
 */
export function useStepsReread() {
  const { user } = useAuth();
  const { rereadSteps, catchUpPending, stepsRevision } = useDanceContext();
  const [windows, setWindows] = useState<CatchUpQuery[]>([]);
  const [result, setResult] = useState<RereadResult | null>(null);
  const userId = user?.id;

  const { mutate: load } = useMutation(fetchPendingCatchUps, {
    onSuccess: (items) => {
      const hint = loadCatchUpHint();
      setWindows(planPostEventCatchUp(items, hint?.userId === userId ? hint : null, Date.now(), true));
      // Entrar a la pantalla (por ejemplo desde "Mirá tus pasos de la fiesta") alcanza: el botón es solo para forzarlo.
      void catchUpPending(items).catch(() => undefined);
    },
  });
  useEffect(() => {
    if (userId && Capacitor.isNativePlatform()) void load(undefined).catch(() => undefined);
  }, [load, userId, stepsRevision]);

  const { mutate: read, isLoading: isReading } = useMutation(rereadSteps, { onSuccess: setResult });
  const reread = useCallback(() => {
    setResult(null);
    void read(undefined).catch(() => setResult({ outcome: "failed", gained: 0 }));
  }, [read]);

  return { windows, reread, isReading, result };
}
