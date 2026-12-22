"use client";

import { AvatarStack } from "@/components/events/home/EventHomeCards";
import { useFollowedAttendees } from "@/hooks/useFollowedAttendees";
import { formatCount, socialLine } from "@/lib/eventDays";
import type { Event } from "@/types/events";

/**
 * "Vale, Nico y 2 más van", "N van" o nada. A quiénes seguís sale de `event.followedGoing` si vino en el detalle; si
 * no, del mismo pedido que usa la hoja "Personas que seguís", que se abre al tocar la línea.
 */
export function EventSocialLine({ event, isPreview, onOpen }: { event: Event; isPreview: boolean; onOpen: () => void }) {
  const needsPeople = !isPreview && event.followedGoing == null && event.goingCount > 0;
  const { attendees } = useFollowedAttendees(event.id, needsPeople);
  const people = event.followedGoing ?? attendees;
  if (event.goingCount <= 0) return null;
  const line = socialLine(people, event.goingCount);
  if (!line) return null;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="-my-3 flex h-11 min-w-0 max-w-full items-center gap-2 rounded-lg text-left text-[13px] text-[#8E8E93] focus-visible:outline-2 focus-visible:outline-accent"
    >
      {line.kind === "count" ? (
        <span>
          <span className="tabular-nums">{formatCount(line.total)}</span> {line.total === 1 ? "va" : "van"}
        </span>
      ) : (
        <>
          <AvatarStack people={people.slice(0, 3)} size={20} overlap={7} />
          <span className="truncate">
            <b className="font-semibold text-[#F5F5F7]">{line.names.join(line.more > 0 ? ", " : " y ")}</b>
            {line.more > 0 && (
              <>
                {" "}y <span className="tabular-nums">{formatCount(line.more)}</span> más
              </>
            )}
            {line.names.length + line.more === 1 ? " va" : " van"}
          </span>
        </>
      )}
    </button>
  );
}
