"use client";

import "./crews.css";
import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Calendar } from "lucide-react";
import { CrewMonogram, initialsOf } from "@/components/match/CrewMonogram";
import { formatTempCrewEventDate } from "@/components/match/TempCrewCards";
import { crewLeaderLabel, mosaicMembers } from "@/lib/crewCards";
import { formatSteps } from "@/lib/crewRanking";
import { eventPath } from "@/lib/eventPath";
import { isValidImageUrl } from "@/lib/utils";
import type { PermanentCrew, PermanentCrewMember } from "@/services/match";

const TILE_COLORS = ["#3B3F4A", "#4A3B45", "#2F4A44", "#4A4433"];

function MosaicTile({ member, color }: { member: PermanentCrewMember; color: string }) {
  const [failed, setFailed] = useState(false);
  const src = !failed && isValidImageUrl(member.avatarUrl) ? member.avatarUrl.trim() : null;
  return (
    <span className="relative flex min-h-0 min-w-0 items-center justify-center text-[10px] font-bold text-[#F5F5F7]" style={{ backgroundColor: color }}>
      {src ? (
        <Image src={src} alt="" fill sizes="56px" draggable={false} onError={() => setFailed(true)} className="object-cover" />
      ) : (
        initialsOf(member.name || member.username || "?")
      )}
    </span>
  );
}

/** Las crews no tienen foto propia: se arma con las de hasta 4 integrantes. */
export function CrewMosaic({ crew, monogramClassName = "size-14 rounded-2xl" }: { crew: Pick<PermanentCrew, "name" | "members">; monogramClassName?: string }) {
  const members = mosaicMembers(crew.members);
  if (members.length === 0) return <CrewMonogram name={crew.name} className={monogramClassName} />;
  return (
    <span aria-hidden="true" data-count={members.length} className="crew-mosaic shrink-0">
      {members.map((member, index) => (
        <MosaicTile key={member.userId} member={member} color={TILE_COLORS[index]} />
      ))}
    </span>
  );
}

/** El toque de la fila de abajo llega a 44px hacia arriba, sin agrandar lo que se ve. */
const rowTouch = "relative z-[1] before:absolute before:inset-x-0 before:bottom-0 before:-top-2.5 before:content-['']";

/** Tarjeta sólida de una crew tuya: tocarla abre su chat; la fila de abajo, su próxima fiesta. */
export function CrewCard({ crew, userId }: { crew: PermanentCrew; userId?: string }) {
  const leader = crewLeaderLabel(crew, userId);
  const next = crew.nextEvent;
  const nextDate = next ? formatTempCrewEventDate(next.date).replace(",", "").toLowerCase() : "";
  return (
    <div className="crew-card transition-colors hover:bg-[#18181C]">
      <div className="flex items-center gap-2.5 py-3 pl-3 pr-4">
        <CrewMosaic crew={crew} />
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-[16px] font-semibold leading-tight text-[#F5F5F7]">
            {/* El link cubre toda la tarjeta. */}
            <Link
              href={`/chat/squad/${crew.id}`}
              className="block truncate after:absolute after:inset-0 after:rounded-[20px] after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
            >
              {crew.name}
            </Link>
          </h3>
          <p className="m-0 mt-1 truncate text-[13px] leading-tight tracking-[-0.02em] text-[#8E8E93]">
            {crew.memberCount} {crew.memberCount === 1 ? "integrante" : "integrantes"}
            {leader && <> · <span className="text-[#F5F5F7]">#1 {leader}</span></>}
          </p>
        </div>
        {crew.totalSteps !== undefined && (
          <div className="shrink-0 text-right">
            <div className="font-display text-[18px] leading-tight tabular-nums text-accent">{formatSteps(crew.totalSteps)}</div>
            <div className="mt-[3px] font-display text-[9px] leading-tight tracking-[0.04em] text-[#8E8E93]">Pasos</div>
          </div>
        )}
      </div>

      {/* undefined: el backend todavía no manda la próxima fiesta, así que no se dice que no hay. */}
      {next !== undefined && (
        <div className="mx-4 flex h-[34px] items-center border-t-[0.5px] border-white/[0.08] text-[13px] text-[#8E8E93]">
          {next ? (
            <Link href={eventPath(next)} className={`${rowTouch} flex h-full min-w-0 flex-1 items-center gap-[7px] rounded focus-visible:outline-2 focus-visible:outline-accent`}>
              <Calendar className="size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="shrink-0">Próxima:</span>
              <span className="truncate font-semibold text-[#F5F5F7]">{[next.title, nextDate].filter(Boolean).join(" · ")}</span>
            </Link>
          ) : (
            <>
              <Calendar className="mr-[7px] size-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">Sin próxima salida</span>
              <Link
                href={`/crews/${crew.id}?asociar=1`}
                aria-label={`Asociar fiesta a ${crew.name}`}
                className={`${rowTouch} flex h-full shrink-0 items-center rounded pl-4 font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent`}
              >
                Asociar fiesta
              </Link>
            </>
          )}
        </div>
      )}
    </div>
  );
}
