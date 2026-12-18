"use client";

import Link from "next/link";
import { Capacitor } from "@capacitor/core";
import { BellRing, Crosshair, MessageCircle, Navigation } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassSheet } from "@/components/ui/GlassSheet";
import type { CrewFinderView } from "@/hooks/useCrewFinder";
import { formatAgo, withinGpsError } from "@/lib/crewFinder";
import { LOCATE_NEAR_M, directionsUrl, formatLocateDistance } from "@/lib/finderGuidance";
import { cn } from "@/lib/utils";
import type { CrewFinderMember } from "@/types/crewFinder";

interface PersonSheetProps {
  open: boolean;
  finder: CrewFinderView;
  /** Queda el último mientras la hoja se cierra. */
  member: CrewFinderMember | null;
  name: string;
  crewId: string;
  onClose: () => void;
  onLocate: (userId: string) => void;
}

const TILE =
  "flex min-h-[112px] flex-1 flex-col items-start justify-between rounded-[18px] p-4 text-left transition-transform active:scale-[0.98] disabled:opacity-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ROW =
  "flex min-h-14 w-full items-center gap-3.5 px-1 text-left text-[17px] font-medium text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent rounded-control";

function openDirections(lat: number, lng: number) {
  const ios = Capacitor.getPlatform() === "ios" || (typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent));
  window.open(directionsUrl(lat, lng, ios ? "ios" : "other"), "_blank", "noopener,noreferrer");
}

/**
 * La ficha de alguien de la crew (dic 2026, como la de Encontrar): lejos, "Cómo llegar" (Mapas a pie) es lo principal;
 * cerca (60 m o menos, o UWB ya conectado), "Localizar" pasa adelante y abre la pantalla de búsqueda.
 */
export function PersonSheet({ open, finder, member, name, crewId, onClose, onLocate }: PersonSheetProps) {
  const reading = member ? finder.readingFor(member) : null;
  const near =
    !!member &&
    !!reading &&
    (finder.uwbStatus(member.userId) === "running" ||
      (reading.distance !== null && (reading.distance <= LOCATE_NEAR_M || withinGpsError(reading))));
  const distance =
    reading && reading.distance !== null
      ? withinGpsError(reading)
        ? `a menos de ${formatLocateDistance(reading.uncertainty ?? 0)}`
        : formatLocateDistance(reading.distance, reading.mode !== "uwb")
      : null;
  const ago = member?.location ? formatAgo(Date.parse(member.location.at), finder.now) : null;
  const status = [distance, member?.lockedOnly ? "con el teléfono bloqueado" : member?.live ? "con root abierto" : ago].filter(Boolean).join(" · ") || "Sin ubicación todavía";
  const sent = member ? finder.pingedRecently(member.userId) : false;
  const location = member?.location ?? null;

  const directions = (
    <button
      type="button"
      onClick={() => location && openDirections(location.lat, location.lng)}
      disabled={!location}
      className={cn(TILE, near ? "bg-surface-2 text-ink" : "bg-accent text-on-accent")}
    >
      <Navigation className="size-[26px]" strokeWidth={2.2} aria-hidden="true" />
      <span className="flex flex-col gap-1">
        <span className="text-[17px] font-bold">Cómo llegar</span>
        <span className={cn("text-[13px]", near ? "text-ink-2" : "font-medium")}>Abre Mapas a pie</span>
      </span>
    </button>
  );
  const locate = (
    <button
      type="button"
      onClick={() => member && onLocate(member.userId)}
      className={cn(TILE, near ? "bg-accent text-on-accent" : "bg-surface-2 text-ink")}
    >
      <Crosshair className="size-[26px]" strokeWidth={2.2} aria-hidden="true" />
      <span className="flex flex-col gap-1">
        <span className="text-[17px] font-bold">Localizar</span>
        <span className={cn("text-[13px]", near ? "font-medium" : "text-ink-2")}>
          {near ? "Está cerca: flecha exacta" : "Flecha exacta de cerca"}
        </span>
      </span>
    </button>
  );

  return (
    <GlassSheet open={open && !!member} onClose={onClose} title={name}>
      {member && (
        <div className="flex flex-col gap-5 pb-2">
          <div className="flex items-center gap-3.5">
            <span className={cn("rounded-full p-[2px]", member.live ? "bg-accent" : "bg-transparent")}>
              <Avatar src={member.avatarUrl ?? undefined} fallback={name.charAt(0).toUpperCase()} name={name} size="md" />
            </span>
            <span className="text-[15px] text-ink-2">{status}</span>
          </div>
          <div className="flex gap-3">
            {near ? locate : directions}
            {near ? directions : locate}
          </div>
          <div className="flex flex-col border-t border-line">
            <button
              type="button"
              onClick={() => void finder.ping(member.userId).catch(() => undefined)}
              disabled={sent}
              className={ROW}
            >
              <BellRing className="size-[22px]" aria-hidden="true" />
              {sent ? "Ya le avisaste" : "Avisarle que lo estás buscando"}
            </button>
            <Link href={`/chat/squad/${crewId}`} className={cn(ROW, "border-t border-line")}>
              <MessageCircle className="size-[22px]" aria-hidden="true" />
              Chat de la crew
            </Link>
          </div>
        </div>
      )}
    </GlassSheet>
  );
}
