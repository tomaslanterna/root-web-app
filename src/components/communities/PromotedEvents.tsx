"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  CalendarDays,
  ChevronRight,
  Loader2,
  Music,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { CommunityManageEventsModal } from "./CommunityManageEventsModal";
import { useCommunityPromotedEvents } from "@/hooks/useCommunities";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { eventPath } from "@/lib/eventPath";
import { INFO_GLASS_PILL, INFO_LABEL, INFO_ROW, INFO_SECTION } from "./infoStyles";

interface PromotedEventsProps {
  communityId: string;
  isRRPP: boolean;
  isMember: boolean;
}

export function PromotedEvents({
  communityId,
  isRRPP,
  isMember,
}: PromotedEventsProps) {
  const {
    promotedEvents,
    catalog,
    isLoading,
    isSaving,
    error,
    loadEvents,
    updatePromoted,
  } = useCommunityPromotedEvents(communityId);

  const [isManageModalOpen, setIsManageModalOpen] = useState(false);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleSaveEvents = async (selectedIds: string[]) => {
    await updatePromoted(selectedIds);
  };

  const handleRemoveSingle = async (eventId: string) => {
    const nextIds = promotedEvents
      .filter((e) => e.id !== eventId)
      .map((e) => e.id);
    await updatePromoted(nextIds);
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Título chico como en la info de la crew; quien gestiona elige los eventos con la píldora de vidrio. */}
      <div className="flex min-h-9 items-center justify-between gap-3">
        <h3 className={INFO_LABEL}>
          Eventos promocionados
          {promotedEvents.length > 0 && <span className="ml-1.5 font-normal tabular-nums text-white/40">{promotedEvents.length}</span>}
        </h3>
        {isRRPP && (
          <button type="button" onClick={() => setIsManageModalOpen(true)} className={INFO_GLASS_PILL}>
            <SlidersHorizontal className="size-3.5 text-[#D4FF00]" aria-hidden="true" />
            Gestionar
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="m-0 px-1 text-xs text-red-400">
          {error}
        </p>
      )}

      {isLoading && promotedEvents.length === 0 ? (
        <div className={`${INFO_SECTION} flex justify-center py-8`}>
          <Loader2 className="size-6 animate-spin text-[#D4FF00]" aria-label="Cargando eventos" />
        </div>
      ) : promotedEvents.length === 0 ? (
        <div className={`${INFO_SECTION} flex flex-col items-center gap-1 px-5 py-6 text-center`}>
          <span className="mb-1.5 flex size-11 items-center justify-center rounded-full bg-white/[0.06]">
            <CalendarDays className="size-5 text-white/50" aria-hidden="true" />
          </span>
          <p className="m-0 text-[15px] font-semibold text-white">Todavía no hay eventos</p>
          <p className="m-0 max-w-xs text-[13px] text-white/50">
            {isRRPP
              ? "Elegí las fechas que querés destacar para los miembros."
              : "Cuando el equipo destaque fechas, van a aparecer acá."}
          </p>
          {isRRPP && (
            <button
              type="button"
              onClick={() => setIsManageModalOpen(true)}
              className="mt-3 flex h-10 items-center gap-1.5 rounded-full bg-accent px-4 text-[14px] font-semibold text-on-accent transition-transform active:scale-[0.98]"
            >
              <Plus className="size-4" aria-hidden="true" /> Elegir eventos
            </button>
          )}
        </div>
      ) : (
        <ul className={`${INFO_SECTION} m-0 list-none divide-y divide-white/[0.06] p-0`}>
          {promotedEvents.map((event) => {
            const eventDate = parseEventRealDate(event.date);
            const isValidDate = !Number.isNaN(eventDate.getTime());
            const when = isValidDate
              ? eventDate.toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "")
              : "";
            const meta = [when, event.location].filter(Boolean).join(" · ");
            return (
              <li key={event.id} className="flex items-center">
                <Link href={eventPath(event)} className={`${INFO_ROW} min-w-0 flex-1`}>
                  <span className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-white/[0.06]">
                    {event.cinematicBannerUrl ? (
                      <Image src={event.cinematicBannerUrl} alt="" fill unoptimized sizes="48px" className="object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center">
                        <Music className="size-5 text-white/40" aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-medium text-white">{event.title}</span>
                    {meta && <span className="truncate text-xs text-white/45">{meta}</span>}
                  </span>
                  {!isRRPP && <ChevronRight className="size-4 shrink-0 text-white/30" aria-hidden="true" />}
                </Link>
                {isRRPP && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveSingle(event.id)}
                    disabled={isSaving}
                    aria-label={`Quitar ${event.title} de la comunidad`}
                    className="mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-white/40 transition-colors hover:bg-red-500/15 hover:text-red-400 disabled:opacity-50"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* RRPP Modal to Manage Events */}
      {isRRPP && (
        <CommunityManageEventsModal
          isOpen={isManageModalOpen}
          onClose={() => setIsManageModalOpen(false)}
          catalog={catalog}
          selectedEventIds={promotedEvents.map((e) => e.id)}
          onSave={handleSaveEvents}
          isSaving={isSaving}
        />
      )}
    </div>
  );
}
