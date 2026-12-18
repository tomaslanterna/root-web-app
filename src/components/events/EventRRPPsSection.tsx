"use client";

import { useLayoutEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Loader2, MessageSquare, Ticket } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useDirectChat } from "@/hooks/useDirectChat";
import { rrppTicketUrl } from "@/lib/rrppTicket";
import type { EventRRPP } from "@/types/events";

interface EventRRPPsSectionProps {
  rrpps: EventRRPP[];
  /** Link de entradas del evento: lo usa "Ir a la ticketera" mientras el RRPP no tenga uno propio. */
  ticketUrl?: string | null;
}

/**
 * RRPPs oficiales del evento. Tocar uno abre su hoja: "Ir a la ticketera" (si hay link de entradas) y "Chatear con …",
 * que abre el chat directo como antes.
 */
export function EventRRPPsSection({ rrpps, ticketUrl }: EventRRPPsSectionProps) {
  const [open, setOpen] = useState(false);
  // Queda el último mientras la hoja se cierra.
  const [selected, setSelected] = useState<EventRRPP | null>(null);

  // Con cacheComponents la pantalla queda guardada al irse (al chat, a la ticketera, al perfil): al volver, cerrada.
  useLayoutEffect(() => () => setOpen(false), []);

  if (rrpps.length === 0) return null;

  return (
    <section aria-labelledby="event-rrpps-title" className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id="event-rrpps-title" className="m-0 text-[17px] font-semibold">RRPPs oficiales</h3>
        <p className="m-0 text-[13px] text-ink-3">¿Dudas con entradas, listas o cómo llegar? Escribiles.</p>
      </div>
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {rrpps.map((rrpp) => {
          const displayName = rrpp.name || rrpp.username;
          return (
            <li key={rrpp.userId}>
              <button
                type="button"
                onClick={() => {
                  setSelected(rrpp);
                  setOpen(true);
                }}
                aria-haspopup="dialog"
                aria-label={`${displayName}, RRPP oficial`}
                className="w-full min-h-11 flex items-center gap-3 rounded-xl text-left active:opacity-70 transition-opacity motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-accent"
              >
                <Avatar
                  src={rrpp.avatarUrl ?? undefined}
                  fallback={displayName}
                  className="size-12 shrink-0 rounded-full border border-line bg-surface-2 text-ink-2 text-base font-bold"
                />
                <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <span className="text-[15px] font-semibold text-ink truncate">{displayName}</span>
                  <span className="label-mono text-ink-3">RRPP oficial</span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
      <RrppSheet open={open} rrpp={selected} ticketUrl={ticketUrl} onClose={() => setOpen(false)} />
    </section>
  );
}

interface RrppSheetProps {
  open: boolean;
  rrpp: EventRRPP | null;
  ticketUrl?: string | null;
  onClose: () => void;
}

/** Hoja de un RRPP del evento, misma que "Nuevo chat" y la de organizadores. */
function RrppSheet({ open, rrpp, ticketUrl, onClose }: RrppSheetProps) {
  const { startChat, isAuthLoading, currentUserId, pendingUserId, failedUserId } = useDirectChat();

  const displayName = rrpp ? rrpp.name || rrpp.username : "";
  const firstName = displayName.split(/\s+/)[0] || displayName;
  const ticket = rrpp ? rrppTicketUrl(rrpp.ticketUrl, ticketUrl) : null;
  // No puede escribirse a sí mismo. Sin sesión, startChat lleva al login (como antes).
  const isSelf = !!rrpp && !!currentUserId && rrpp.userId === currentUserId;
  const isPending = !!rrpp && pendingUserId === rrpp.userId;
  const hasFailed = !!rrpp && failedUserId === rrpp.userId;

  const goToTicketera = () => {
    if (!ticket) return;
    onClose();
    // Igual que "Conseguir ticket": en la app nativa abre el navegador del sistema.
    window.open(ticket.url, "_blank", "noopener,noreferrer");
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
