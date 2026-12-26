"use client";

import Link from "next/link";
import { BadgeCollection } from "@/components/profile/BadgeCollection";
import { AgendaRowContent } from "@/components/events/home/EventHomeCards";
import { useOpenEvent } from "@/hooks/useOpenEvent";
import { useUpcomingParties } from "@/hooks/useUpcomingParties";
import { dayHeading, parseEventDate } from "@/lib/eventDays";
import { eventPath } from "@/lib/eventPath";
import type { Event } from "@/types/events";

interface ProfilePartiesProps {
  username: string;
  viewerId: string;
  isOwner: boolean;
  initialBadgeId: string | null;
}

/** Pestaña Fiestas del perfil: a las que va (marcó "voy") y a las que fue (sus insignias, con la llegada confirmada). */
export function ProfileParties({ username, viewerId, isOwner, initialBadgeId }: ProfilePartiesProps) {
  const upcoming = useUpcomingParties(username, viewerId);
  return (
    <>
      {!!upcoming?.length && (
        <section aria-label="Próximas fiestas" className="mx-auto mb-7 max-w-xl">
          <h3 className="m-0 mb-3 font-display text-lg">{isOwner ? "Vas a ir" : "Va a ir"}</h3>
          <div className="flex flex-col gap-2">
            {upcoming.map((event) => <PartyRow key={event.id} event={event} />)}
          </div>
        </section>
      )}
      <BadgeCollection
        username={username}
        isOwner={isOwner}
        initialBadgeId={initialBadgeId}
        // Con próximas fiestas a la vista (o por llegar) no se dice que no hay ninguna.
        showEmpty={upcoming?.length === 0}
      />
    </>
  );
}

function PartyRow({ event }: { event: Event }) {
  const openEvent = useOpenEvent();
  const date = parseEventDate(event.date);
  const { label, detail } = dayHeading(date, new Date());
  const day = label === "Hoy" || label === "Mañana" ? label : `${label} ${detail}`;
  return (
    <Link
      href={eventPath(event)}
      onClick={() => openEvent(event)}
      className="agenda-row block transition-transform active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span className="flex h-full items-center gap-3 pl-2 pr-3">
        <AgendaRowContent event={event} trailing={<span className="shrink-0 text-[13px] font-semibold text-accent">{day}</span>} />
      </span>
    </Link>
  );
}
