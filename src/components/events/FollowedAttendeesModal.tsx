"use client";

import Link from "next/link";
import { ChevronRight, Loader2, Users } from "lucide-react";
import { useFollowedAttendees } from "@/hooks/useFollowedAttendees";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Avatar } from "@/components/ui/Avatar";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { loginHref } from "@/lib/loginDestination";

interface FollowedAttendeesModalProps {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  totalGoingCount: number;
}

const primaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-sm font-semibold text-on-accent active:scale-[0.97] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const secondaryButton =
  "inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-surface-2 px-5 text-sm font-semibold text-ink active:scale-[0.97] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent";

/** Bottom sheet con las personas que seguís y van al evento. Se cierra con la barrita, deslizando o tocando afuera. */
export function FollowedAttendeesModal({ eventId, isOpen, onClose, totalGoingCount }: FollowedAttendeesModalProps) {
  const { isLoggedIn, attendees, total, hasMore, isLoading, isFirstLoad, error, reload, loadMore } =
    useFollowedAttendees(eventId, isOpen);

  const goingLabel = `${totalGoingCount} ${totalGoingCount === 1 ? "persona va" : "personas van"}`;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      hideHeader
      ariaLabel="Personas que seguís y van al evento"
      minHeight={320}
      bodyClassName="px-0 pt-0"
    >
      <header className="px-5 pb-4 pt-1">
        <h3 className="m-0 text-xl font-semibold text-ink">Personas que seguís</h3>
        <p className="m-0 mt-1 text-sm text-ink-2">
          {isLoggedIn && !isFirstLoad
            ? `${total} de las que seguís · ${goingLabel} en total`
            : `${goingLabel} en total`}
        </p>
      </header>

      <div className="px-3">
        {!isLoggedIn ? (
          <div className="flex flex-col items-center gap-4 px-4 py-12 text-center">
            <p className="m-0 max-w-xs text-sm text-ink-2">Iniciá sesión para ver quiénes de las personas que seguís van.</p>
            <Link href={loginHref()} className={primaryButton} onClick={onClose}>
              Iniciar sesión
            </Link>
          </div>
        ) : isFirstLoad ? (
          <ul className="m-0 list-none p-0" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex animate-pulse items-center gap-3 px-2 py-2.5">
                <span className="size-12 rounded-full bg-surface-2" />
                <span className="flex flex-1 flex-col gap-1.5">
                  <span className="h-3.5 w-32 rounded bg-white/10" />
                  <span className="h-3 w-20 rounded bg-white/5" />
                </span>
              </li>
            ))}
          </ul>
        ) : error && attendees.length === 0 ? (
          <div className="flex flex-col items-center gap-4 px-4 py-12 text-center">
            <p className="m-0 text-sm text-ink-2">No pudimos cargar la lista.</p>
            <button type="button" onClick={reload} className={secondaryButton}>
              Reintentar
            </button>
          </div>
        ) : attendees.length > 0 ? (
          <ul className="m-0 list-none p-0">
            {attendees.map((attendee) => (
              <li key={attendee.id}>
                <Link
                  href={`/profile/${encodeURIComponent(attendee.username)}`}
                  onClick={onClose}
                  className="flex items-center gap-3 rounded-2xl px-2 py-2.5 transition-colors active:bg-white/[0.06] hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Avatar src={attendee.avatarUrl} fallback={attendee.name} size="md" className="size-12 border-0 bg-surface-2" />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className="truncate text-[15px] font-semibold text-ink">{attendee.name}</span>
                      {attendee.isKycVerified && (
                        <VerifiedBadge size="md" />
                      )}
                    </span>
                    <span className="truncate text-[13px] text-ink-2">@{attendee.username}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
            <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-surface-2 text-ink-3">
              <Users className="size-6" aria-hidden="true" />
            </span>
            <p className="m-0 text-sm font-semibold text-ink">Nadie que seguís marcó “Voy” todavía.</p>
            <p className="m-0 max-w-xs text-[13px] text-ink-3">
              El total incluye a todas las personas que van, aunque no las sigas.
            </p>
          </div>
        )}

        {isLoggedIn && hasMore && (
          <div className="px-2 pt-3">
            <button type="button" disabled={isLoading} onClick={loadMore} className={`${secondaryButton} w-full`}>
              {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {isLoading ? "Cargando" : "Ver más personas"}
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
