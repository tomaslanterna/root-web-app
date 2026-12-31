"use client";

import { useMemo } from "react";
import { EventContextMenu } from "@/components/events/home/EventContextMenu";
import { EventPosterCard } from "@/components/events/home/EventHomeCards";
import { dayGroupStyle, POSTER_LAYOUT } from "@/components/events/home/PosterGrid";
import { DayHeader } from "@/components/events/home/ViewSwitch";
import { useEventCardActions } from "@/hooks/useEventCardActions";
import type { RsvpPatch } from "@/hooks/useEventRsvp";
import { groupEventsByDay } from "@/lib/eventDays";
import type { Event } from "@/types/events";

/**
 * Eventos del buscador, igual que la vista Afiches de `/events`: por día (la tarjeta solo dice la hora), con Voy y
 * mantener apretado. `onPatch` tiene que ser estable.
 */
export function EventSearchResults({ events, onPatch }: { events: Event[]; onPatch: (eventId: string, patch: RsvpPatch) => void }) {
  const { toggleGoing, openMenu, openMenuId, menuProps } = useEventCardActions(events, onPatch);
  const days = useMemo(() => groupEventsByDay(events, new Date()), [events]);

  return (
    <>
      <div className="flex flex-col gap-[30px]">
        {days.map((day, dayIndex) => (
          <section
            key={day.key}
            aria-labelledby={`search-day-${day.key}`}
            className="flex flex-col gap-3.5"
            style={dayGroupStyle("grid", day.events.length, dayIndex)}
          >
            <DayHeader id={`search-day-${day.key}`} label={day.label} detail={day.detail} />
            <div className={POSTER_LAYOUT}>
              {day.events.map((event, eventIndex) => (
                <EventPosterCard
                  key={event.id}
                  event={event}
                  onToggleGoing={toggleGoing}
                  onOpenMenu={openMenu}
                  priority={dayIndex === 0 && eventIndex < 4}
                  hidden={openMenuId === event.id}
                  origin="/search"
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      <EventContextMenu {...menuProps} />
    </>
  );
}
