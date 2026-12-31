"use client";

import { useCallback, useEffect, useState } from "react";
import { useDanceContext } from "@/context/DanceContext";
import { useMutation } from "@/hooks/useMutation";
import { danceApi, type CrewRankingEntry, type DanceCrew, type DanceSession } from "@/services/dance";

/** Una entrada por fiesta (las sesiones de un mismo evento se suman), de la más reciente a la más vieja. */
function aggregateByEvent(sessions: DanceSession[]) {
  const byEvent = new Map<string, DanceSession>();
  for (const session of sessions) {
    const existing = byEvent.get(session.eventId);
    if (existing) existing.stepsCount += session.stepsCount;
    else byEvent.set(session.eventId, { ...session });
  }
  return [...byEvent.values()].sort(
    (a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime(),
  );
}

export function useDanceStats() {
  const load = useMutation(async () => {
    const [sessions, crews] = await Promise.all([danceApi.getSessions(), danceApi.getMyCrews()]);
    return { parties: aggregateByEvent(sessions), crews };
  });
  const [rankings, setRankings] = useState<Record<string, CrewRankingEntry[]>>({});
  const ranking = useMutation(async ({ crewId, eventId }: { crewId: string; eventId: string }) => ({
    crewId,
    entries: await danceApi.getCrewEventRanking(crewId, eventId),
  }), {
    onSuccess: ({ crewId, entries }) => setRankings((current) => ({ ...current, [crewId]: entries })),
  });

  // stepsRevision: la puesta al día sumó pasos con la pantalla abierta.
  const { stepsRevision } = useDanceContext();
  const { mutate } = load;
  useEffect(() => {
    void mutate(undefined).catch(() => undefined);
  }, [mutate, stepsRevision]);

  const { mutate: loadRanking } = ranking;
  const loadCrewRankings = useCallback((crews: DanceCrew[], eventId: string) => {
    for (const crew of crews) void loadRanking({ crewId: crew.id, eventId }).catch(() => undefined);
  }, [loadRanking]);

  return {
    parties: load.data?.parties ?? [],
    crews: load.data?.crews ?? [],
    // Al refrescar se sigue viendo lo que había.
    isLoading: !load.data && (load.isLoading || !load.error),
    error: load.data ? null : load.error,
    retry: () => void mutate(undefined).catch(() => undefined),
    rankings,
    isLoadingRankings: ranking.isLoading,
    loadCrewRankings,
  };
}
