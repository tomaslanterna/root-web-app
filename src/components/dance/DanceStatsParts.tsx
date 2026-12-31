import "./dance-stats.css";
import Link from "next/link";
import type { ReactNode } from "react";
import { CrewMosaic } from "@/components/match/CrewCard";
import { formatSteps, rankingName } from "@/lib/crewRanking";
import { cn } from "@/lib/utils";
import type { CrewRankingEntry, DanceCrew } from "@/services/dance";

const GRAY = "text-[#8E8E93]";
const LABEL = "m-0 font-display text-[11px] leading-[1.2] tracking-[0.06em]";

export function DanceSection({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section className={cn("flex flex-col gap-2.5", className)}>
      <h2 className={cn(LABEL, "px-1.5 text-accent")}>{title}</h2>
      {children}
    </section>
  );
}

/** Barra fina. `percent`: 0 a 100. */
function Bar({ percent, lime, className }: { percent: number; lime: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("dance-bar", className)}>
      <span data-lime={lime ? "" : undefined} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** La última fiesta. Sin `title`, todavía no hubo ninguna: la misma tarjeta, en gris. */
export function LastPartyCard({ label, date, steps, title }: { label: string; date?: string; steps: number; title?: string }) {
  const empty = title === undefined;
  return (
    <section aria-label={label} className="relative">
      {!empty && <div aria-hidden="true" className="dance-ticket__halo" />}
      <div className="dance-ticket">
        <div className="flex items-center justify-between gap-3">
          <h2 className={cn(LABEL, empty ? GRAY : "text-accent")}>{label}</h2>
          {date && <span className={cn("shrink-0 text-[12.5px] leading-[1.2]", GRAY)}>{date}</span>}
        </div>
        <p className="m-0 mt-3 flex items-baseline gap-2.5">
          <span className={cn("font-display text-[min(60px,calc((100vw-148px)/4))] tracking-[-0.02em] tabular-nums", empty ? "text-[#5C5C61]" : "text-accent")}>
            {formatSteps(steps)}
          </span>
          <span className={cn("text-[17px] leading-tight", GRAY)}>pasos</span>
        </p>
        {empty ? (
          <p className={cn("m-0 mt-2.5 text-[15px] leading-snug", GRAY)}>
            Todavía no registraste pasos. Activá Dance Stats en tu próxima fiesta.
          </p>
        ) : (
          <p className="m-0 mt-2.5 truncate text-[15px] font-semibold leading-[1.3]">{title}</p>
        )}
      </div>
    </section>
  );
}

interface RereadStepsProps {
  /** "22:00 a 06:00": el horario que se cuenta en la última fiesta. */
  schedule?: string;
  label: string;
  isReading: boolean;
  message?: string;
  onReread: () => void;
}

/** Debajo de la última fiesta, solo en la app: qué horario se cuenta y volver a leer los pasos del teléfono. */
export function RereadSteps({ schedule, label, isReading, message, onReread }: RereadStepsProps) {
  return (
    <div className="px-1.5 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] leading-[1.3]">
        {schedule && <span className={cn("tabular-nums", GRAY)}>De {schedule}</span>}
        <button
          type="button"
          disabled={isReading}
          onClick={onReread}
          className="relative cursor-pointer rounded font-semibold text-accent before:absolute before:-inset-x-2 before:-inset-y-3.5 before:content-[''] hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-60"
        >
          {isReading ? "Leyendo…" : label}
        </button>
      </div>
      <p role="status" className={cn("m-0 text-[13px] leading-snug", GRAY, message && "mt-2")}>{message}</p>
    </div>
  );
}

interface CrewNightCardProps {
  crew: DanceCrew;
  /** undefined: el ranking todavía no llegó (o falló). */
  ranking: CrewRankingEntry[] | undefined;
  isLoading: boolean;
  userId?: string;
}

/** Una crew en la última fiesta: solo quienes bailaron. */
export function CrewNightCard({ crew, ranking, isLoading, userId }: CrewNightCardProps) {
  const entries = [...(ranking ?? [])].sort((a, b) => b.steps - a.steps);
  const dancers = entries.filter((entry) => entry.steps > 0);
  const top = dancers[0]?.steps || 1;
  const myIndex = dancers.findIndex((entry) => entry.userId === userId);
  return (
    <article className="dance-card px-4 pb-3 pt-3.5">
      <div className="flex items-center gap-3">
        <CrewMosaic crew={{ name: crew.name, members: crew.members?.length ? crew.members : entries }} monogramClassName="size-[34px] rounded-[11px] text-[11px]" />
        <h3 className="m-0 min-w-0 flex-1 truncate text-[15.5px] font-bold leading-[1.3]">{crew.name}</h3>
        {myIndex >= 0 && (
          <span className="flex h-[22px] shrink-0 items-center rounded-full bg-white/[0.08] px-2 text-[11.5px] font-bold">
            {myIndex + 1}° de {entries.length}
          </span>
        )}
      </div>
      {dancers.length > 0 ? (
        <ol className="m-0 mt-2 list-none p-0">
          {dancers.map((entry, index) => {
            const isMe = entry.userId === userId;
            return (
              <li key={entry.userId} className="flex h-[34px] items-center gap-2.5">
                <span className={cn("w-4 shrink-0 text-[12.5px] font-bold tabular-nums", GRAY)}>{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className={cn("flex justify-between gap-3 text-[13.5px] leading-[1.3]", isMe ? "font-bold" : "font-medium")}>
                    <span className="truncate">{rankingName(entry)}{isMe && " (vos)"}</span>
                    <span className="shrink-0 tabular-nums">{formatSteps(entry.steps)}</span>
                  </div>
                  <Bar className="mt-[5px]" lime={isMe} percent={Math.round((entry.steps / top) * 100)} />
                </div>
              </li>
            );
          })}
        </ol>
      ) : ranking ? (
        <p className={cn("m-0 mt-2.5 text-[13.5px] leading-snug", GRAY)}>Nadie registró pasos.</p>
      ) : (
        isLoading && <div role="status" aria-label="Cargando ranking" className="mt-4 h-4 rounded bg-white/[0.06] motion-safe:animate-pulse" />
      )}
      <div className="mt-1 flex justify-end">
        <Link
          href={`/crews/${crew.id}`}
          aria-label={`Ver ranking de ${crew.name}`}
          className="relative rounded text-[13px] font-semibold leading-[1.3] text-accent before:absolute before:-inset-x-3 before:-bottom-3 before:-top-2 before:content-[''] hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent"
        >
          Ver ranking ›
        </Link>
      </div>
    </article>
  );
}

/** Fiestas con pocos registros: una fila por fiesta, la de más pasos en lima. */
export function PartyList({ parties }: { parties: { eventId: string; eventTitle: string; stepsCount: number }[] }) {
  const max = Math.max(...parties.map((party) => party.stepsCount), 0);
  return (
    <ul className="m-0 mt-1.5 list-none p-0">
      {parties.map((party) => (
        <li key={party.eventId} className="py-[11px]">
          <div className="flex gap-2.5 text-[14px] leading-[1.3]">
            <span className="min-w-0 flex-1 truncate font-semibold">{party.eventTitle}</span>
            <span className="shrink-0 font-bold tabular-nums">{formatSteps(party.stepsCount)}</span>
          </div>
          <Bar className="mt-[7px]" lime={max > 0 && party.stepsCount === max} percent={max ? Math.round((party.stepsCount / max) * 100) : 0} />
        </li>
      ))}
    </ul>
  );
}

export function TotalsRow({ steps, parties }: { steps: number; parties: number }) {
  return (
    <dl className="dance-card m-0 flex h-[70px] items-center !rounded-[20px]">
      {([[steps, "pasos"], [parties, parties === 1 ? "fiesta" : "fiestas"]] as const).map(([value, label], index) => (
        <div key={index} className={cn("flex flex-1 flex-col-reverse items-center gap-[5px]", index > 0 && "border-l-[0.5px] border-white/10 py-1")}>
          <dt className={cn("text-[11.5px] leading-[1.2]", GRAY)}>{label}</dt>
          <dd className="m-0 font-display text-[17px] leading-[1.1] tabular-nums">{formatSteps(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
