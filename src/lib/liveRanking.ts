import type { EventLiveRankingEntry, EventLiveRankingResponse } from "@/services/events";

/** Vos, si estás en la fiesta: los pasos de este teléfono van más adelantados que los del backend. */
export interface LiveRankingMe {
  userId: string;
  name: string;
  username: string;
  avatarUrl?: string;
  steps: number;
}

export interface LiveRankingView {
  entries: EventLiveRankingEntry[];
  totalDancers: number;
  activeDancers: number;
  totalEventSteps: number;
}

/**
 * El ranking en vivo con tus pasos de este momento. El backend no manda a quien no podés ver (perfil privado que no
 * seguís, o un bloqueo), pero lo cuenta en los puestos y en los totales. Por eso los puestos se recalculan acá solo si
 * se ve a todos; si falta alguien valen los del backend, con el salto.
 */
export function withMySteps(ranking: EventLiveRankingResponse | null, me: LiveRankingMe | null): LiveRankingView {
  if (!ranking) return { entries: [], totalDancers: 0, activeDancers: 0, totalEventSteps: 0 };
  let { totalDancers, activeDancers, totalEventSteps } = ranking;
  const everyoneVisible = ranking.data.length >= totalDancers;
  let entries = [...ranking.data];

  if (me) {
    const mine = entries.find((entry) => entry.userId === me.userId);
    if (mine) {
      const steps = Math.max(mine.steps, me.steps);
      totalEventSteps += steps - mine.steps;
      if (!mine.isActive) activeDancers += 1;
      entries = entries.map((entry) => (entry === mine ? { ...mine, steps, isActive: true } : entry));
    } else {
      totalDancers += 1;
      activeDancers += 1;
      totalEventSteps += me.steps;
      entries.push({ ...me, rank: totalDancers, isActive: true });
    }
  }

  if (everyoneVisible) {
    entries.sort((a, b) => b.steps - a.steps);
    entries = entries.map((entry, index) => ({ ...entry, rank: index + 1 }));
  }
  return { entries, totalDancers, activeDancers, totalEventSteps };
}
