"use client";

import Link from "next/link";
import { Capacitor } from "@capacitor/core";
import { BellRing, Crosshair, MessageCircle, Navigation, X } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassSheet } from "@/components/ui/GlassSheet";
import type { FinderEntry } from "@/components/match/finder/FinderRadar";
import type { CrewFinderView } from "@/hooks/useCrewFinder";
import { personActions, precisionText } from "@/lib/crewFinder";
import { directionsUrl } from "@/lib/finderGuidance";
import { cn } from "@/lib/utils";

interface PersonSheetProps {
  open: boolean;
  finder: CrewFinderView;
  /** Queda el último mientras la hoja se cierra. */
  entry: FinderEntry | null;
  crewId: string;
  onClose: () => void;
  onLocate: (userId: string) => void;
}

const TILE =
  "flex min-h-[112px] flex-1 basis-0 flex-col items-start justify-start gap-3 rounded-[18px] p-4 text-left transition-transform active:scale-[0.97] disabled:opacity-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent";
const ROW =
  "flex min-h-14 w-full items-center gap-3.5 px-1 text-left text-[17px] font-medium text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-accent rounded-control";

function openDirections(lat: number, lng: number) {
  const ios = Capacitor.getPlatform() === "ios" || (typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent));
  window.open(directionsUrl(lat, lng, ios ? "ios" : "other"), "_blank", "noopener,noreferrer");
}

function photoRing(entry: FinderEntry): string {
  if (entry.kind === "locked") return "0 0 0 2px rgba(212,255,0,0.55)";
  if (entry.kind === "stale") return "0 0 0 2px rgba(255,255,255,0.28)";
  if (entry.kind === "live" || entry.kind === "searching") {
    return entry.reading.mode === "uwb" ? "0 0 0 2.5px #D4FF00, 0 0 0 6px rgba(212,255,0,0.18)" : "0 0 0 2px #D4FF00";
  }
  return "0 0 0 1px rgba(255,255,255,0.14)";
}

/**
 * La ficha de alguien de la crew (dic 2026, como la de Encontrar): arriba quién es y su estado en palabras, la distancia
 * grande y su precisión ("Distancia exacta", "Por GPS, con un margen de ±18 m"). Abajo, "Cómo llegar" (Mapas a pie)
 * siempre a la izquierda y "Localizar" siempre a la derecha (Mathi, 18/12): cada uno en lima solo cuando los sensores ya
 * alcanzan para que funcione bien (`personActions`), y si no, gris con lo que le falta. Es el único camino a Localizar
 * desde el radar y la lista.
 */
export function PersonSheet({ open, finder, entry, crewId, onClose, onLocate }: PersonSheetProps) {
  const member = entry?.member ?? null;
  const reading = entry?.reading ?? null;
  const precision = reading ? precisionText(reading) : null;
  const sent = member ? finder.pingedRecently(member.userId) : false;
  const location = member?.location ?? null;
  const lime = !!entry && (entry.kind === "live" || entry.kind === "searching");
  const actions =
    member && reading
      ? personActions({
          member,
          reading,
          nowMs: finder.now,
          uwb: {
            supported: !!finder.capabilities?.supported,
            denied: finder.uwbStatus(member.userId) === "denied",
            paused: finder.uwbPaused,
          },
        })
      : null;
  const directionsReady = !!actions?.directions.ready;
  const locateReady = !!actions?.locate.ready;

  const directions = (
    <button
      type="button"
      onClick={() => location && openDirections(location.lat, location.lng)}
      disabled={!location}
      className={cn(TILE, directionsReady ? "bg-accent text-on-accent" : "bg-surface-2 text-ink")}
    >
      <Navigation className="size-[26px]" strokeWidth={2.2} aria-hidden="true" />
      <span className="flex flex-col gap-1">
        <span className="text-[17px] font-bold">Cómo llegar</span>
        <span className={cn("text-[13px] leading-snug", directionsReady ? "font-medium" : "text-ink-2")}>{actions?.directions.sub}</span>
      </span>
    </button>
  );
  const locate = (
    <button
      type="button"
      onClick={() => member && onLocate(member.userId)}
      className={cn(TILE, locateReady ? "bg-accent text-on-accent" : "bg-surface-2 text-ink")}
    >
      <Crosshair className="size-[26px]" strokeWidth={2.2} aria-hidden="true" />
      <span className="flex flex-col gap-1">
        <span className="text-[17px] font-bold">Localizar</span>
        <span className={cn("text-[13px] leading-snug", locateReady ? "font-medium" : "text-ink-2")}>{actions?.locate.sub}</span>
      </span>
    </button>
  );

  return (
    <GlassSheet open={open && !!entry} onClose={onClose} title={entry?.name ?? ""} bareHeader>
      {entry && member && (
        <div className="flex flex-col gap-4 px-3 pb-2 pt-1">
          <div className="flex items-center gap-3.5">
            <span aria-hidden="true" className="size-14 shrink-0 rounded-full" style={{ boxShadow: photoRing(entry) }}>
              <Avatar src={member.avatarUrl ?? undefined} fallback={entry.name.charAt(0).toUpperCase()} className="size-full border-0 bg-[#2A2E35] text-[22px]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
              <span className="truncate text-[22px] font-bold tracking-[-0.01em]">{entry.name}</span>
              <span className={cn("text-[14px] leading-snug", lime ? "text-accent" : "text-ink-2")}>{entry.status}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-2 text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <X className="size-[18px]" strokeWidth={2.4} aria-hidden="true" />
            </button>
          </div>
          {entry.distance && (
            <div className="flex flex-col gap-1.5">
              <span className={cn("num-display text-[44px] leading-none tabular-nums", entry.distance.exact && "text-accent")}>
                <span className="sr-only">Está </span>
                {entry.distance.text}
              </span>
              {precision && <span className="text-[14px] leading-snug text-ink-2">{precision}</span>}
            </div>
          )}
          <div className="flex gap-3">
            {directions}
            {locate}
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
            <span aria-hidden="true" className="h-px bg-line" />
            <Link href={`/chat/squad/${crewId}`} className={ROW}>
              <MessageCircle className="size-[22px]" aria-hidden="true" />
              Chat de la crew
            </Link>
          </div>
        </div>
      )}
    </GlassSheet>
  );
}
