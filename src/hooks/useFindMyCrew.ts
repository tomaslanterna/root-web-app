"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@/hooks/useMutation";
import { matchApi } from "@/services/match";
import { tempCrewsApi } from "@/services/tempCrews";
import { directCrew, findCrewChoices, finderPath, type FindCrewChoice } from "@/lib/findMyCrew";

/**
 * "Encontrar a mi crew" del contador de pasos. Las crews se piden recién al tocar el botón (no al abrir la home: en una
 * fiesta son miles de teléfonos a la vez). Con una sola crew (o una sola de esta fiesta) va directo; con varias, la
 * hoja para elegir; sin crews, a Crews para armar una.
 */
export function useFindMyCrew(eventId: string) {
  const router = useRouter();
  const [choices, setChoices] = useState<FindCrewChoice[] | null>(null);
  const [failed, setFailed] = useState(false);

  const { mutate: load, isLoading } = useMutation(async () => {
    const [temp, permanent] = await Promise.allSettled([tempCrewsApi.getMine(), matchApi.getPermanentCrews()]);
    if (temp.status === "rejected" && permanent.status === "rejected") throw new Error("crews");
    return findCrewChoices(
      eventId,
      temp.status === "fulfilled" ? temp.value : [],
      permanent.status === "fulfilled" ? permanent.value : [],
    );
  });

  const go = useCallback((crewId: string) => router.push(finderPath(crewId)), [router]);

  const open = useCallback(async () => {
    setFailed(false);
    try {
      const list = await load(undefined);
      if (list.length === 0) {
        router.push("/match");
        return;
      }
      const direct = directCrew(list);
      if (direct) go(direct);
      else setChoices(list);
    } catch {
      setFailed(true);
    }
  }, [go, load, router]);

  return {
    open,
    isLoading,
    failed,
    choices,
    close: () => setChoices(null),
    choose: (crewId: string) => {
      setChoices(null);
      go(crewId);
    },
  };
}
