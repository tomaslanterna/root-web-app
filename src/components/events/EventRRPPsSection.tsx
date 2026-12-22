"use client";

import Link from "next/link";
import { ArrowUpRight, Loader2, MessageSquare, Ticket } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useDirectChat } from "@/hooks/useDirectChat";
import { SectionLabel } from "@/components/events/detail/DetailBits";
import { rrppTicketUrl } from "@/lib/rrppTicket";
import { openTicketera } from "@/lib/ticketExit";
import { cn } from "@/lib/utils";
import type { EventRRPP } from "@/types/events";

interface EventRRPPsSectionProps {
  eventId: string;
  rrpps: EventRRPP[];
  /** Link de entradas del evento: lo usa "Comprar" mientras el RRPP no tenga uno propio. */
  ticketUrl?: string | null;
  /** "Sumá tu link". */
  signupHref: string;
  /** Tocar la fila (fuera de los botones) abre la hoja del RRPP (`RrppSheet`). */
  onOpen: (rrpp: EventRRPP) => void;
  className?: string;
}

/** Sección "RRPP oficiales" del detalle del evento. */
export function EventRRPPsSection({ eventId, rrpps, ticketUrl, signupHref, onOpen, className }: EventRRPPsSectionProps) {
  if (rrpps.length === 0) return null;

  return (
    <section aria-labelledby="event-rrpps-title" className={className}>
      <SectionLabel id="event-rrpps-title">RRPP oficiales</SectionLabel>
      <div className="mt-1.5">
        <RrppList rrpps={rrpps} ticketUrl={ticketUrl} eventId={eventId} variant="glass" onOpen={onOpen} />
      </div>
      <p className="m-0 mt-1 text-[13px] text-[#8E8E93]">
        ¿Sos RRPP de esta fiesta?{" "}
        <Link
          href={signupHref}
          className="inline-flex min-h-11 items-center rounded font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent"
        >
          Sumá tu link
        </Link>
      </p>
    </section>
  );
}

interface RrppListProps {
  eventId: string;
  rrpps: EventRRPP[];
  ticketUrl?: string | null;
  /** "glass": en el detalle, para no competir con la barra de entradas. "solid": lima, en la hoja de entradas. */
  variant: "glass" | "solid";
  onOpen: (rrpp: EventRRPP) => void;
}

/** Filas de RRPP: foto y nombre (abren su hoja), chat directo y "Comprar" con su link. */
export function RrppList({ eventId, rrpps, ticketUrl, variant, onOpen }: RrppListProps) {
  const { startChat, isAuthLoading, currentUserId, pendingUserId, failedUserId } = useDirectChat();

  return (
    <ul className="m-0 list-none p-0">
      {rrpps.map((rrpp) => {
        const displayName = rrpp.name || rrpp.username;
        const ticket = rrppTicketUrl(rrpp.ticketUrl, ticketUrl);
        // No puede escribirse a sí mismo.
        const isSelf = !!currentUserId && rrpp.userId === currentUserId;
        const isPending = pendingUserId === rrpp.userId;
        const buy = ticket && (
          <button
            type="button"
            aria-label={`Comprar con ${displayName}`}
            onClick={() => openTicketera({ url: ticket.url, eventId, origin: `rrpp:${rrpp.userId}` })}
            className={cn(
              "relative flex h-[34px] items-center gap-1 rounded-full px-[13px] text-[13px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              variant === "solid" ? "liquid liquid--accent shrink-0 text-[#0A0A0D] after:absolute after:inset-x-0 after:-inset-y-[5px] after:content-[''] transition-transform active:scale-[0.97] motion-reduce:transition-none" : "text-accent before:absolute before:inset-x-0 before:-inset-y-[5px] before:content-['']",
            )}
          >
            Comprar
            <ArrowUpRight className="size-[13px]" strokeWidth={2.4} aria-hidden="true" />
          </button>
        );
        return (
          <li key={rrpp.userId} className="event-row">
            <div className="flex h-[60px] items-center gap-3">
              <button
                type="button"
                onClick={() => onOpen(rrpp)}
                aria-haspopup="dialog"
                aria-label={`${displayName}, RRPP oficial`}
                className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg text-left transition-opacity active:opacity-70 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Avatar
                  src={rrpp.avatarUrl ?? undefined}
                  fallback={displayName}
                  className="size-10 shrink-0 border-0 bg-[#222226] text-[13px] text-[#F5F5F7]"
                />
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="truncate text-[15px] font-semibold leading-tight text-[#F5F5F7]">{displayName}</span>
                  <span className="font-display text-[9px] tracking-[0.04em] text-[#8E8E93]">RRPP oficial</span>
                </span>
              </button>
              {!isSelf && (
                <span className="glass shrink-0 rounded-full">
                  <button
                    type="button"
                    aria-label={`Chatear con ${displayName}`}
                    aria-busy={isPending}
                    disabled={isAuthLoading || isPending}
                    onClick={() => void startChat(rrpp.userId)}
                    className="relative flex size-[34px] items-center justify-center rounded-full text-[#F5F5F7] before:absolute before:-inset-[5px] before:content-[''] focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {isPending ? (
                      <Loader2 className="size-[15px] animate-spin" aria-hidden="true" />
                    ) : (
                      <MessageSquare className="size-[15px]" aria-hidden="true" />
                    )}
                  </button>
                </span>
              )}
              {buy && (variant === "glass" ? <span className="glass shrink-0 rounded-full">{buy}</span> : buy)}
            </div>
            {failedUserId === rrpp.userId && (
              <p role="alert" className="m-0 pb-2.5 text-[13px] text-danger">
                No pudimos abrir el chat. Probá de nuevo.
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface RrppSheetProps {
  eventId: string;
  open: boolean;
  rrpp: EventRRPP | null;
  ticketUrl?: string | null;
  onClose: () => void;
}

/** Hoja de un RRPP del evento, misma que "Nuevo chat" y la de organizadores. */
export function RrppSheet({ eventId, open, rrpp, ticketUrl, onClose }: RrppSheetProps) {
  const { startChat, isAuthLoading, currentUserId, pendingUserId, failedUserId } = useDirectChat();

  const displayName = rrpp ? rrpp.name || rrpp.username : "";
  const firstName = displayName.split(/\s+/)[0] || displayName;
  const ticket = rrpp ? rrppTicketUrl(rrpp.ticketUrl, ticketUrl) : null;
  // No puede escribirse a sí mismo. Sin sesión, startChat lleva al login (como antes).
  const isSelf = !!rrpp && !!currentUserId && rrpp.userId === currentUserId;
  const isPending = !!rrpp && pendingUserId === rrpp.userId;
  const hasFailed = !!rrpp && failedUserId === rrpp.userId;

  const goToTicketera = () => {
    if (!ticket || !rrpp) return;
    onClose();
    openTicketera({ url: ticket.url, eventId, origin: `rrpp:${rrpp.userId}` });
  };

  return (
    <GlassSheet open={open && !!rrpp} onClose={onClose} title="RRPP oficial">
      {rrpp && (
        <div className="flex flex-col px-4 pt-4">
          <div className="flex flex-col items-center gap-3 text-center">
            <Avatar
              src={rrpp.avatarUrl ?? undefined}
              fallback={displayName}
              className="size-20 rounded-full border border-line bg-surface-2 text-ink-2 text-2xl font-bold"
            />
            <span className="min-w-0 max-w-full flex flex-col gap-1">
              <span className="text-[20px] font-semibold leading-tight text-ink truncate">{displayName}</span>
              <Link
                href={`/profile/${encodeURIComponent(rrpp.username)}`}
                className="text-[14px] text-ink-3 hover:text-ink-2 rounded focus-visible:outline-2 focus-visible:outline-accent"
              >
                @{rrpp.username} · Ver perfil
              </Link>
            </span>
          </div>

          <div className="pt-7 flex flex-col gap-2.5">
            {ticket && (
              <button
                type="button"
                onClick={goToTicketera}
                className="h-[54px] w-full inline-flex items-center justify-center gap-2 rounded-full bg-accent text-[#0A0A0D] text-[17px] font-semibold active:scale-[0.98] transition-transform motion-reduce:transition-none hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <Ticket className="size-5" strokeWidth={2.2} aria-hidden="true" />
                Ir a la ticketera
              </button>
            )}
            {!isSelf && (
              <button
                type="button"
                onClick={() => void startChat(rrpp.userId)}
                disabled={isAuthLoading || isPending}
                aria-busy={isPending}
                className="h-[50px] w-full inline-flex items-center justify-center gap-2 rounded-full bg-white/[0.06] text-[#F5F5F7] text-[16px] font-semibold shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.14)] hover:bg-white/[0.1] active:scale-[0.98] transition-[transform,background-color] motion-reduce:transition-none disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {isPending ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                ) : (
                  <MessageSquare className="size-5" aria-hidden="true" />
                )}
                <span className="truncate">Chatear con {firstName}</span>
              </button>
            )}
            {hasFailed && (
              <p role="alert" className="m-0 text-center text-[13px] text-danger">
                No pudimos abrir el chat. Probá de nuevo.
              </p>
            )}
          </div>
        </div>
      )}
    </GlassSheet>
  );
}
