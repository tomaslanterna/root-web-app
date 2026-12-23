"use client";

import "@/components/match/crews.css";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { DancerFigureIcon } from "@/components/ui/DancerIcon";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { loadScreenData, readScreenData } from "@/lib/screenData";
import { formatSteps } from "@/lib/crewRanking";

interface DanceSession {
  id: string;
  eventId: string;
  eventTitle: string;
  stepsCount: number;
  startTime: string;
}

/** "sáb 12/12". */
function shortDate(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "";
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("es-UY", { ...options, timeZone: "America/Montevideo" }).format(date).replace(/\./g, "");
  return `${part({ weekday: "short" })} ${Number(part({ day: "numeric" }))}/${Number(part({ month: "numeric" }))}`;
}

/** Tarjeta "Tus pasos" de Crews. `crewRank`: tu puesto en tu crew principal, si se sabe. */
export function DanceStatsWidget({ crewRank }: { crewRank?: { rank: number; crewName: string } | null }) {
  const { user } = useAuth();
  const cacheKey = `dance-sessions:${user?.id ?? ""}`;
  // Lo último que se vio, para no mostrar el círculo de carga cada vez que se vuelve a Crews.
  const [sessions, setSessions] = useState<DanceSession[]>(() => readScreenData<DanceSession[]>(cacheKey) ?? []);
  const [isLoading, setIsLoading] = useState(() => readScreenData(cacheKey) === undefined);

  useEffect(() => {
    loadScreenData(cacheKey, () =>
      api.get("/v1/dance/sessions").then((res) => {
        const rawSessions = res.data?.data || [];
        // Agrupar los pasos por eventId
        const aggregatedMap = new Map<string, DanceSession>();

        rawSessions.forEach((session: DanceSession) => {
          if (aggregatedMap.has(session.eventId)) {
            const existing = aggregatedMap.get(session.eventId)!;
            existing.stepsCount += session.stepsCount;
            if (new Date(session.startTime).getTime() > new Date(existing.startTime).getTime()) {
              existing.startTime = session.startTime;
            }
          } else {
            aggregatedMap.set(session.eventId, { ...session });
          }
        });

        // Orden cronológico ascendente: fiesta más antigua a la izquierda, más reciente a la derecha.
        // Las fiestas sin pasos no se muestran (serían barras vacías con "0.0k").
        const sorted = Array.from(aggregatedMap.values()).filter((session) => session.stepsCount > 0).sort(
          (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()
        );
        return sorted;
      }),
    )
      .then(setSessions)
      .catch((err) => console.error("Error fetching sessions for widget:", err))
      .finally(() => setIsLoading(false));
  }, [cacheKey]);

  const last = sessions[sessions.length - 1];
  const totalSteps = sessions.reduce((acc, s) => acc + s.stepsCount, 0);

  return (
    <div className="steps-card-wrap">
      <Link
        href="/dance-ranker"
        aria-label={last ? `Tus pasos: ${formatSteps(totalSteps)}. Ver Dance Stats` : "Tus pasos. Ver Dance Stats"}
        className="steps-card transition-transform active:scale-[0.99] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="absolute left-5 top-[18px] flex items-center gap-[7px] font-display text-[11px] leading-[15px] tracking-[0.04em] text-accent">
          <DancerFigureIcon className="size-[15px]" strokeWidth={2.2} aria-hidden="true" />
          Tus pasos
        </span>
        <span aria-hidden="true" className="steps-card__go absolute right-4 top-4 flex size-10 items-center justify-center rounded-full">
          <ArrowUpRight className="size-[18px]" strokeWidth={2.6} />
        </span>
        {isLoading ? (
          <Loader2 className="absolute left-5 top-[60px] size-5 animate-spin text-[#8E8E93]" aria-label="Cargando estadísticas" />
        ) : (
          <>
            <span className="absolute left-5 top-11 flex items-baseline gap-2">
              <span className={cn("font-display leading-none tabular-nums", totalSteps >= 1_000_000 ? "text-[40px]" : "text-[52px]")}>
                {formatSteps(totalSteps)}
              </span>
              <span className="text-[15px] text-[#8E8E93]">pasos</span>
            </span>
            {/* Una línea; con nombres largos pasa a dos, sin mover la tarjeta. */}
            <span className="absolute bottom-2 left-5 right-4 top-[100px] flex items-center">
              <span className="line-clamp-2 text-[13px] leading-[18px] tracking-[-0.015em] text-[#8E8E93]">
                {last ? (
                  <>
                    Última fiesta · <span className="font-semibold text-[#F5F5F7]">{last.eventTitle}</span>{"\u00a0· "}
                    <span className="whitespace-nowrap">{shortDate(last.startTime)}</span>
                    {crewRank && (
                      <>
                        {"\u00a0· "}<span className="font-semibold text-[#F5F5F7]">{crewRank.rank}.º</span> en {crewRank.crewName}
                      </>
                    )}
                  </>
                ) : (
                  "Todavía no hay registros"
                )}
              </span>
            </span>
          </>
        )}
      </Link>
    </div>
  );
}
