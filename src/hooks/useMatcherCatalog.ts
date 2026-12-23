"use client";
import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { useMutation } from "@/hooks/useMutation";
import { useEventCountry } from "@/hooks/useEventCountry";
import { loadScreenData, readScreenData } from "@/lib/screenData";
import type { EventCountry } from "@/lib/eventCountry";
import { matchApi, type PermanentCrew } from "@/services/match";

export function useMatcherCatalog() {
  const { user } = useAuth();
  const { country } = useEventCountry();
  const myCrewsKey = `crews-mine:${user?.id ?? ""}`;
  const allCrewsKey = `crews-all:${user?.id ?? ""}`;
  const { mutate: loadEvents, data: events, isLoading } = useMutation((of: EventCountry) =>
    loadScreenData(`crews-events:${of}`, () => matchApi.getEvents(of)),
  );
  const { mutate: loadMyCrews, data: myCrewsLoaded, error: myCrewsError } = useMutation((force: boolean) =>
    loadScreenData(myCrewsKey, matchApi.getPermanentCrews, force),
  );
  const { mutate: loadAllCrews, data: allCrewsLoaded, error: allCrewsError } = useMutation((force: boolean) =>
    loadScreenData(allCrewsKey, matchApi.getAllPermanentCrews, force),
  );
  // Al volver a la pestaña se vuelven a pedir, pero mientras tanto se ve lo que ya había.
  const myCrewsData = myCrewsLoaded ?? readScreenData<PermanentCrew[]>(myCrewsKey);
  const allCrewsData = allCrewsLoaded ?? readScreenData<PermanentCrew[]>(allCrewsKey);
  const { mutate: mutateCreateCrew, isLoading: isCreatingCrew } = useMutation(matchApi.createPermanentCrew);
  const { mutate: mutateJoinPublic, isLoading: isJoiningCrew } = useMutation(matchApi.joinPublicCrew);

  const [localCreatedCrews, setLocalCreatedCrews] = useState<PermanentCrew[]>([]);

  const fetchCrews = useCallback(async (force = false) => {
    const tasks: Promise<unknown>[] = [loadAllCrews(force)];
    if (user?.id) {
      tasks.push(loadMyCrews(force));
    }
    await Promise.allSettled(tasks);
  }, [user?.id, loadMyCrews, loadAllCrews]);

  useEffect(() => {
    if (!country) return;
    void loadEvents(country).catch(() => undefined);
  }, [loadEvents, country]);

  useEffect(() => {
    void fetchCrews();
  }, [fetchCrews]);

  // Combine user's permanent crews deduplicating by id
  const fetchedMyCrews = myCrewsData ?? [];
  const permanentCrews = [
    ...fetchedMyCrews,
    ...localCreatedCrews.filter((lc) => !fetchedMyCrews.some((mc) => mc.id === lc.id)),
  ];

  // All crews in the country: fetched list merged with any locally created crews
  const baseAllCrews = allCrewsData ?? [];
  const allCrews = [
    ...baseAllCrews,
    ...localCreatedCrews.filter((lc) => !baseAllCrews.some((c) => c.id === lc.id)),
  ];

  const createCrew = async (payload?: {
    name?: string;
    memberIds?: string[];
    eventIds?: string[];
    isPublic?: boolean;
    friends?: Array<{ id: string; name: string; username: string; avatarUrl?: string }>;
  }) => {
    const crewName = payload?.name?.trim() || "Nueva Crew";
    const createdCrew = await mutateCreateCrew({
      name: crewName,
      memberIds: payload?.memberIds,
      eventIds: payload?.eventIds,
      isPublic: payload?.isPublic,
    });

    if (createdCrew?.id) {
      setLocalCreatedCrews((prev) => [
        createdCrew,
        ...prev.filter((c) => c.id !== createdCrew.id),
      ]);
      void fetchCrews(true);
      return createdCrew.id;
    }

    return "";
  };

  /** Unirse a una crew pública del listado; devuelve su id. */
  const joinPublicCrew = async (crewId: string) => {
    const crew = await mutateJoinPublic(crewId);
    void fetchCrews(true);
    return crew?.id ?? crewId;
  };

  // Solo la primera vez: un refresco no tapa la pantalla con el esqueleto.
  const isCatalogLoading =
    (allCrewsData === undefined && !allCrewsError) ||
    (user?.id ? myCrewsData === undefined && !myCrewsError : false);

  return {
    events: events ?? [],
    permanentCrews: user ? permanentCrews : [],
    allCrews,
    isLoading,
    crewsLoading: isCatalogLoading,
    isCreatingCrew,
    createCrew,
    joinPublicCrew,
    isJoiningCrew,
    refreshCrews: () => fetchCrews(true),
  };
}
