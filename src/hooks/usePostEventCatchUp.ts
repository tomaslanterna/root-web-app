import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useMutation } from "@/hooks/useMutation";
import { readPartySteps } from "@/hooks/usePedometer";
import { isDocumentHidden, watchAppVisibility } from "@/lib/appVisibility";
import { isPermissionsPromptPending, platform, requestAppPermission } from "@/lib/nativePermissions";
import {
  isCatchUpHintExpired,
  markCatchUpRead,
  newCatchUpHint,
  planPostEventCatchUp,
  shouldCheckCatchUp,
  updateCatchUpHint,
  type CatchUpQuery,
  type PendingCatchUp,
} from "@/lib/nativeLiveStatus";
import { loadCatchUpHint, readNativeArrival, readNativeCatchUps, saveCatchUpHint } from "@/lib/nativeSession";
import { claimDanceMemory } from "@/lib/venuePresence";
import { fetchPendingCatchUps, sendDanceCatchUp } from "@/services/presence";

/** `updated`: sumó pasos; `same`: el teléfono no tiene más que root; `empty`: no hay pasos que leer; `failed`: no se pudo. */
export interface RereadResult {
  outcome: "updated" | "same" | "empty" | "failed";
  gained: number;
}

/** Tope del backend por fiesta (ports.MaxDanceStepsPerSession). */
const MAX_PARTY_STEPS = 60_000;

/**
 * Puesta al día después de la fiesta: a quien estuvo en una que ya no acepta deltas del conteo en vivo (fin + 2 h 5 min,
 * menos de 90 días) se le lee Salud y el podómetro en el horario de la fiesta y se manda el total; el backend guarda el
 * mayor. Corre sola al abrir la app y con el botón "Volver a leer". Cuándo toca: src/lib/nativeLiveStatus.ts.
 */
export function usePostEventCatchUp(userId: string | null) {
  const { mutate: loadPending } = useMutation(fetchPendingCatchUps);
  const { mutate: submit } = useMutation(sendDanceCatchUp);
  const [stepsRevision, setStepsRevision] = useState(0);
  const runningRef = useRef<Promise<RereadResult> | null>(null);

  /** Lee una fiesta y manda lo que falte. */
  const catchUp = useCallback(
    async (query: CatchUpQuery) => {
      const { sensorSteps, healthSteps } = await readPartySteps(query.fromMs, query.toMs);
      const total = Math.min(MAX_PARTY_STEPS, Math.max(sensorSteps ?? 0, healthSteps ?? 0));
      const result = { total, gained: 0, failed: sensorSteps == null && healthSteps == null };
      if (total <= query.serverSteps && !query.changed && !(query.first && total > 0)) return result;
      try {
        const saved = await submit({
          eventId: query.eventId,
          totalSteps: total,
          from: new Date(query.fromMs).toISOString(),
          to: new Date(query.toMs).toISOString(),
          healthSteps: healthSteps ?? undefined,
          sensorSteps: sensorSteps ?? undefined,
          platform: platform(),
        });
        result.gained = Math.max(0, saved.steps - query.serverSteps);
      } catch (error) {
        // 409: ya no corresponde (vencida o sin asistencia). Cualquier otro error se reintenta en 10 min.
        if ((error as { response?: { status?: number } })?.response?.status !== 409) result.failed = true;
      }
      return result;
    },
    [submit],
  );

  const run = useCallback(
    async (manual: boolean, given?: PendingCatchUp[]): Promise<RereadResult> => {
      const nothing: RereadResult = { outcome: "empty", gained: 0 };
      if (!userId || !Capacitor.isNativePlatform()) return nothing;
      claimDanceMemory(userId);
      const now = Date.now();
      let hint = loadCatchUpHint();
      // Una llegada que registró el nativo (por ejemplo, subida sin conexión después de la fiesta) y esta página no vio.
      const seen = await readNativeArrival(userId);
      if (seen && (!hint || hint.userId !== userId || (hint.eventId !== seen.eventId && seen.endMs >= hint.endMs))) {
        hint = updateCatchUpHint(hint, { userId, eventId: seen.eventId, endMs: seen.endMs, atVenue: true, left: false, now });
        saveCatchUpHint(hint);
      }
      if (hint && isCatchUpHintExpired(hint, { userId, now })) {
        saveCatchUpHint(null);
        hint = null;
      }
      // La lista que trajo el bootstrap del nativo (hace menos de 1 min): no hace falta pedirla, y sirve aunque esta
      // página no haya visto la llegada. Con el botón se pide siempre, para comparar con lo que hay guardado ahora.
      let items: PendingCatchUp[] | null = manual ? null : (given ?? (await readNativeCatchUps(userId)));
      if (!manual && (items ? planPostEventCatchUp(items, hint, now).length === 0 : !shouldCheckCatchUp(hint, { userId, now }))) {
        return nothing;
      }
      // Con la hoja de permisos del primer inicio sin responder no se toca el sensor (sacaría el diálogo del sistema).
      if (await isPermissionsPromptPending()) return { outcome: "failed", gained: 0 };
      if (manual) await requestAppPermission("health");
      if (hint) {
        hint = { ...hint, lastAttemptAt: now };
        saveCatchUpHint(hint);
      }

      let gained = 0;
      let found = false;
      let failed = false;
      try {
        items ??= await loadPending(undefined);
        const newest = items[0];
        for (const query of planPostEventCatchUp(items, hint, now, manual)) {
          const result = await catchUp(query);
          gained += result.gained;
          found ||= result.total > 0;
          failed ||= result.failed;
          // Se relee: mientras tanto un live-status puede haber anotado una salida.
          const current = loadCatchUpHint();
          hint = markCatchUpRead(
            current?.userId === userId ? current : newCatchUpHint(userId, newest.eventId, Date.parse(newest.endsAt)),
            query,
            { now, failed: result.failed },
          );
          saveCatchUpHint(hint);
        }
      } catch (error) {
        console.warn("No se pudo hacer la puesta al día después de la fiesta", error);
        failed = true;
      }
      if (gained > 0) {
        setStepsRevision((revision) => revision + 1);
        return { outcome: "updated", gained };
      }
      if (found && !failed) return { outcome: "same", gained: 0 };
      return failed ? { outcome: "failed", gained: 0 } : nothing;
    },
    [userId, loadPending, catchUp],
  );

  /** Una a la vez: el botón (o una lista recién pedida) espera a la que esté corriendo y después lee. */
  const start = useCallback(
    async (manual: boolean, given?: PendingCatchUp[]): Promise<RereadResult> => {
      if (runningRef.current && !manual && !given) return runningRef.current;
      const previous = runningRef.current;
      const current = (async () => {
        await previous?.catch(() => undefined);
        return run(manual, given);
      })();
      runningRef.current = current;
      try {
        return await current;
      } finally {
        if (runningRef.current === current) runningRef.current = null;
      }
    },
    [run],
  );

  useEffect(() => {
    const check = () => void start(false).catch(() => undefined);
    if (!isDocumentHidden()) check();
    return watchAppVisibility(
      (visible) => {
        if (visible) check();
      },
      { debounceMs: 1000 },
    );
  }, [start]);

  const rereadSteps = useCallback(() => start(true), [start]);
  /** Lee sola lo que toque de una lista ya pedida, aunque este teléfono no recuerde la fiesta (Dance Stats). */
  const catchUpPending = useCallback((items: PendingCatchUp[]) => start(false, items), [start]);
  return { rereadSteps, catchUpPending, stepsRevision };
}
