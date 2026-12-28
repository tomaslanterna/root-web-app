"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, Loader2, Share2, Trophy, UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useEventRrppRanking, useRrppPanel, useRrppProfileEvents } from "@/hooks/useRrpp";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { LoginRequired } from "@/components/ui/LoginRequired";
import { Avatar } from "@/components/ui/Avatar";
import { RrppShareSheet } from "@/components/rrpp/RrppShareSheet";
import { TicketClicks } from "@/components/events/TicketClicks";
import { eventPath } from "@/lib/eventPath";
import { canUseRrppTools } from "@/lib/rrppPermissions";
import { rrppLink } from "@/lib/rrppReferral";
import { funnelSteps } from "@/lib/rrppPanel";
import { shareCaption, shareDateLabel, upcomingShareEvents } from "@/lib/rrppShareCard";
import { createProfileShareCard } from "@/services/rrppShare";
import { cn } from "@/lib/utils";
import type { RrppFunnel, RrppPanelEvent } from "@/types/rrpp";

/** Embudo de un evento: trajiste → con "voy" → llegaron (geocerca). */
function FunnelBars({ funnel }: { funnel: RrppFunnel }) {
  return (
    <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0">
      {funnelSteps(funnel).map((step) => (
        <li key={step.key} className="rounded-xl bg-surface-2 p-2.5">
          <span className="num-display block text-[26px] font-black leading-none text-ink">{step.value}</span>
          <span className="mt-1 block text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{step.label}</span>
          <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-black/40">
            <span className="block h-full rounded-full bg-accent" style={{ width: `${step.percent}%` }} />
          </span>
          {step.rate && <span className="mt-1 block text-[11px] text-ink-2">{step.rate}</span>}
        </li>
      ))}
    </ol>
  );
}

function EventRanking({ eventId, viewerId }: { eventId: string; viewerId?: string }) {
  const { ranking, isLoading, error } = useEventRrppRanking(eventId);
  if (isLoading && !ranking) {
    return (
      <div className="flex justify-center py-4">
        <Loader2 className="size-5 animate-spin text-ink-3" aria-label="Cargando ranking" />
      </div>
    );
  }
  if (error && !ranking) return <p className="m-0 py-3 text-sm text-ink-2">No pudimos cargar el ranking.</p>;
  if (!ranking || ranking.rrpps.length === 0) return <p className="m-0 py-3 text-sm text-ink-2">Todavía no hay RRPP con gente en este evento.</p>;
  return (
    <>
      {ranking.ticketClicks !== undefined && (
        <p className="m-0 mb-2 px-2.5 text-xs text-ink-2">
          <b className="text-ink">{ranking.ticketClicks}</b> {ranking.ticketClicks === 1 ? "clic" : "clics"} a entradas en todo el evento
        </p>
      )}
      <ol className="m-0 list-none space-y-1.5 p-0">
        {ranking.rrpps.map((entry, index) => (
          <li
            key={entry.userId}
            className={cn("flex items-center gap-3 rounded-xl px-2.5 py-2", entry.userId === viewerId ? "bg-accent/10" : "bg-surface-2")}
          >
            <span className="num-display w-5 text-center text-sm font-black text-ink-3">{index + 1}</span>
            <Avatar src={entry.avatarUrl ?? undefined} fallback={(entry.name || entry.username).charAt(0).toUpperCase()} name={entry.name || entry.username} username={entry.username} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-ink">
                {entry.name || entry.username}
              </span>
              <span className="block truncate text-xs text-ink-3">
                @{entry.username}
                {entry.official ? " · oficial" : ""}
                {entry.userId === viewerId && <span className="text-accent"> · vos</span>}
              </span>
            </span>
            {entry.ticketClicks !== undefined && (
              <span className="text-right text-xs leading-tight text-ink-2">
                <span className="num-display block text-base font-black text-ink">{entry.ticketClicks}</span>
                {entry.ticketClicks === 1 ? "clic" : "clics"}
              </span>
            )}
            <span className="text-right text-xs leading-tight text-ink-2">
              <span className="num-display block text-base font-black text-ink">{entry.arrived}</span>
              llegaron
            </span>
            <span className="text-right text-xs leading-tight text-ink-2">
              <span className="num-display block text-base font-black text-ink">{entry.going}</span>
              voy
            </span>
          </li>
        ))}
      </ol>
    </>
  );
}

function EventCard({ event, viewerId }: { event: RrppPanelEvent; viewerId?: string }) {
  const [showRanking, setShowRanking] = useState(false);
  const path = eventPath({ id: event.eventId, slug: event.slug });
  return (
    <li className="rounded-card border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-xs font-black tracking-[0.06em] text-accent">{shareDateLabel(event.date) || "Fecha a confirmar"}</p>
          <h3 className="m-0 mt-1 line-clamp-2 text-[17px] font-black uppercase leading-tight text-ink">{event.title}</h3>
          {event.location && <p className="m-0 mt-0.5 truncate text-xs text-ink-2">{event.location}</p>}
        </div>
        {event.official && (
          <span className="shrink-0 rounded-full bg-accent/12 px-2.5 py-1 text-[11px] font-bold text-accent">RRPP oficial</span>
        )}
      </div>
      {event.ticketClicks !== undefined && (
        <div className="mt-3">
          <TicketClicks count={event.ticketClicks} />
        </div>
      )}
      <div className="mt-3">
        <FunnelBars funnel={event} />
      </div>
      <div className="mt-3 flex gap-2">
        <Link
          href={path}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-surface-2 text-sm font-semibold text-ink transition-colors hover:bg-[#23272D]"
        >
          Compartir
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={() => setShowRanking((open) => !open)}
          aria-expanded={showRanking}
          className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-surface-2 text-sm font-semibold text-ink transition-colors hover:bg-[#23272D]"
        >
          <Trophy className="size-4" aria-hidden="true" />
          Ranking
          <ChevronDown className={cn("size-4 transition-transform", showRanking && "rotate-180")} aria-hidden="true" />
        </button>
      </div>
      {showRanking && (
        <div className="mt-3">
          <EventRanking eventId={event.eventId} viewerId={viewerId} />
        </div>
      )}
    </li>
  );
}

/** /rrpp: panel del RRPP. Por evento, cuánta gente trajo con su link, cuántos tienen "voy" y cuántos llegaron. */
export default function RrppPanelPage() {
  const { user, isLoading: authLoading } = useAuth();
  const goBack = useBackNavigation("/settings");
  const allowed = canUseRrppTools(user);
  const { panel, isLoading, error } = useRrppPanel(allowed);
  const [showProfileShare, setShowProfileShare] = useState(false);
  const profileEvents = useRrppProfileEvents(user?.username, showProfileShare);

  if (!authLoading && !user) return <LoginRequired />;

  const alias = user?.username ?? "";
  const profileLink = alias ? rrppLink(`/profile/${encodeURIComponent(alias)}`, alias, typeof window === "undefined" ? undefined : window.location.origin) : "";

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <ScreenHeader title="Panel RRPP" onBack={goBack} />

      <div className="relative flex flex-1 flex-col">
        {!authLoading && !allowed ? (
          <section className="w-full max-w-2xl mx-auto px-4 py-20 text-center">
            <p className="m-0 text-lg font-bold text-ink">Esta sección es para RRPP</p>
            <p className="m-0 mt-2 text-sm text-ink-2">Si trabajás como RRPP, escribinos desde Ayuda para activarla.</p>
          </section>
        ) : (
          <div className="w-full max-w-2xl mx-auto px-4 pt-5 space-y-6">
            <section className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-center gap-3">
                <Avatar src={user?.avatarUrl ?? undefined} fallback={(user?.name || alias).charAt(0).toUpperCase()} name={user?.name || alias} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="m-0 truncate text-[15px] font-bold text-ink">{user?.name || alias}</p>
                  <p className="m-0 truncate text-xs text-ink-2">@{alias}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowProfileShare(true)}
                  className="flex h-11 shrink-0 items-center gap-1.5 rounded-control bg-accent px-4 text-sm font-bold text-on-accent transition-transform active:scale-[0.98]"
                >
                  <Share2 className="size-4" aria-hidden="true" />
                  Mi perfil
                </button>
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl bg-surface-2 p-3">
                <UserPlus className="size-5 shrink-0 text-accent" aria-hidden="true" />
                <p className="m-0 flex-1 text-sm text-ink-2">Cuentas nuevas por tu link</p>
                <span className="num-display text-2xl font-black text-ink">{panel?.signups ?? (isLoading ? "–" : 0)}</span>
              </div>
            </section>

            <section>
              <h2 className="m-0 mb-1 text-xs font-bold uppercase tracking-[0.14em] text-ink-3">Tus eventos</h2>
              <p className="m-0 mb-3 text-xs leading-snug text-ink-2">
                Gente que entró por tu link, cuántos tienen &quot;Voy&quot; hoy y cuántos llegaron a la fiesta. Se actualiza cada minuto.
              </p>
              {isLoading ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="size-6 animate-spin text-ink-3" aria-label="Cargando" />
                </div>
              ) : error && !panel ? (
                <p role="alert" className="m-0 rounded-card border border-line bg-surface p-4 text-sm text-ink-2">
                  No pudimos cargar tu panel. Probá de nuevo en un rato.
                </p>
              ) : panel && panel.events.length > 0 ? (
                <ul className="m-0 list-none space-y-3 p-0">
                  {panel.events.map((event) => (
                    <EventCard key={event.eventId} event={event} viewerId={user?.id} />
                  ))}
                </ul>
              ) : (
                <div className="rounded-card border border-line bg-surface p-5 text-sm leading-relaxed text-ink-2">
                  Todavía no trajiste gente con tu link. Abrí un evento, tocá compartir y mandá tu link o la imagen con QR:
                  cada persona que entre y marque &quot;Voy&quot; va a aparecer acá.
                </div>
              )}
            </section>
          </div>
        )}

        {alias && allowed && (
          <RrppShareSheet
            open={showProfileShare}
            onClose={() => setShowProfileShare(false)}
            title="Compartir tu perfil"
            link={profileLink}
            caption={shareCaption("profile", "", profileLink)}
            createImage={async (format) => {
              const events = upcomingShareEvents(await profileEvents.load(), new Date());
              return createProfileShareCard(
                { name: user?.name || alias, username: alias, avatarUrl: user?.avatarUrl ?? null },
                events.map((event) => ({ title: event.title, date: event.date, location: event.location })),
                profileLink,
                format,
              );
            }}
          />
        )}
      </div>
    </main>
  );
}
