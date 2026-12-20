"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Link2, Radar, Trophy } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { VerifiedBadge } from "@/components/ui/VerifiedBadge";
import { TemporalTag } from "@/components/match/TempCrewCards";
import { finderPath } from "@/lib/findMyCrew";
import { resolveDeepLinkPath } from "@/lib/deepLinks";
import { avatarPeople, memberNamesLine, sharedLinks, sortMembers } from "@/lib/crewChatInfo";
import { cn, isValidImageUrl } from "@/lib/utils";
import type { ChatInfo, ChatMessage, ChatParticipant } from "@/services/chat";

/** Foto del grupo: el flyer del evento en una crew temporal, si no hasta tres integrantes encimados. */
export function CrewChatPhoto({ chatInfo, meId, size }: { chatInfo: ChatInfo; meId?: string; size: "sm" | "lg" }) {
  const banner = chatInfo.crew_type === "temporary" && isValidImageUrl(chatInfo.event_image) ? chatInfo.event_image.trim() : null;
  const box = size === "sm" ? "size-9" : "size-24";
  if (banner) {
    return (
      <span
        aria-hidden="true"
        className={cn(box, "shrink-0 rounded-full bg-surface-2 bg-cover bg-center border border-white/15")}
        style={{ backgroundImage: `url(${banner})` }}
      />
    );
  }
  const people = avatarPeople(chatInfo.participants ?? [], meId);
  if (people.length <= 1) {
    const person = people[0];
    return (
      <span aria-hidden="true" className={cn(box, "shrink-0 rounded-full overflow-hidden flex")}>
        <Avatar src={person?.avatarUrl} fallback={person?.name || "C"} className="size-full text-sm" />
      </span>
    );
  }
  // Como la foto de un grupo sin foto propia: las caras encimadas dentro del mismo círculo.
  const slots = people.length === 2
    ? ["left-0 top-0 w-[62%] h-[62%]", "right-0 bottom-0 w-[62%] h-[62%]"]
    : ["left-[19%] top-0 w-[58%] h-[58%]", "left-0 bottom-0 w-[54%] h-[54%]", "right-0 bottom-0 w-[54%] h-[54%]"];
  return (
    <span aria-hidden="true" className={cn(box, "relative shrink-0 rounded-full bg-white/[0.06] border border-white/10")}>
      {people.map((person, index) => (
        <span key={person.id} className={cn("absolute rounded-full overflow-hidden flex ring-2 ring-[#0B0D10]", slots[index])}>
          <Avatar src={person.avatarUrl} fallback={person.name || "U"} className={cn("size-full", size === "sm" ? "text-[8px]" : "text-base")} />
        </span>
      ))}
    </span>
  );
}

interface CrewChatHeaderProps {
  chatInfo: ChatInfo;
  meId?: string;
  onBack: () => void;
  onOpenInfo: () => void;
  rankingHref: string;
}

/**
 * Encabezado del chat de una crew como el de un grupo de WhatsApp (iOS 26): botones de vidrio flotando sobre los
 * mensajes, volver redondo, una cápsula con la foto, el nombre y los integrantes que abre la info de la crew, y el
 * ranking a la derecha.
 */
export function CrewChatHeader({ chatInfo, meId, onBack, onOpenInfo, rankingHref }: CrewChatHeaderProps) {
  const isTemp = chatInfo.crew_type === "temporary";
  const name = chatInfo.name?.trim() || (isTemp ? "Crew temporal" : "Crew");
  const names = memberNamesLine(chatInfo.participants ?? [], meId);
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onBack}
        aria-label="Volver"
        className="glass size-11 shrink-0 rounded-full flex items-center justify-center text-white md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4FF00]"
      >
        <ChevronLeft className="size-6 -ml-0.5" aria-hidden="true" />
      </button>
      <div className="glass min-w-0 h-12 rounded-full">
        <button
          type="button"
          onClick={onOpenInfo}
          aria-haspopup="dialog"
          aria-label={`Info de ${name}`}
          className="relative h-full max-w-full rounded-full pl-1.5 pr-4 flex items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4FF00]"
        >
          <CrewChatPhoto chatInfo={chatInfo} meId={meId} size="sm" />
          <span className="min-w-0 flex flex-col leading-tight">
            <span className="text-[15px] font-bold text-white truncate">{name}</span>
            <span className="text-xs text-white/70 truncate">{names || `${chatInfo.participants?.length ?? 0} integrantes`}</span>
          </span>
        </button>
      </div>
      <span className="flex-1" />
      <Link
        href={rankingHref}
        aria-label="Ranking de la crew"
        className="glass size-11 shrink-0 rounded-full flex items-center justify-center text-[#D4FF00] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4FF00]"
      >
        <Trophy className="size-5" aria-hidden="true" />
      </Link>
    </div>
  );
}

interface CrewChatInfoSheetProps {
  open: boolean;
  onClose: () => void;
  chatInfo: ChatInfo;
  meId?: string;
  messages: ChatMessage[];
  hasMoreMessages: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
}

const LINKS_PREVIEW = 4;
const TILE = "glass flex-1 min-w-0 h-[68px] rounded-2xl flex flex-col items-center justify-center gap-1.5 text-[12px] font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4FF00]";
const SECTION = "rounded-2xl bg-white/[0.04] border border-white/[0.07] overflow-hidden";
const ROW = "flex items-center gap-3 px-4 py-3 min-h-14 hover:bg-white/[0.04] active:bg-white/[0.06] transition-colors";

/**
 * Info de la crew, como la de un grupo de WhatsApp: foto, nombre, accesos (ranking, encontrar a la crew, evento),
 * los links y eventos que se mandaron en el chat y los integrantes. Se abre tocando la cápsula del encabezado.
 */
export function CrewChatInfoSheet({ open, onClose, chatInfo, meId, messages, hasMoreMessages, isLoadingMore, onLoadMore }: CrewChatInfoSheetProps) {
  const [showAllLinks, setShowAllLinks] = useState(false);
  const isTemp = chatInfo.crew_type === "temporary";
  const name = chatInfo.name?.trim() || (isTemp ? "Crew temporal" : "Crew");
  const participants = useMemo(() => chatInfo.participants ?? [], [chatInfo.participants]);
  const members = useMemo(() => sortMembers(participants, meId), [participants, meId]);
  const links = useMemo(() => sharedLinks(messages, resolveDeepLinkPath), [messages]);
  const byId = useMemo(() => new Map<string, ChatParticipant>(participants.map((p) => [p.id, p])), [participants]);
  const visibleLinks = showAllLinks ? links : links.slice(0, LINKS_PREVIEW);
  const squadId = chatInfo.squad_id;
  const dateFormat = new Intl.DateTimeFormat("es-UY", { day: "numeric", month: "short" });

  return (
    <GlassSheet open={open} onClose={onClose} title="Info de la crew" size="tall">
      <div className="px-4 pb-[calc(1.5rem+var(--root-safe-bottom))] flex flex-col gap-6">
        <div className="flex flex-col items-center text-center gap-2 pt-2">
          <CrewChatPhoto chatInfo={chatInfo} meId={meId} size="lg" />
          <h3 className="mt-1 text-[22px] font-bold text-white leading-tight break-words">{name}</h3>
          <p className="flex items-center gap-2 text-sm text-white/60">
            {isTemp && <TemporalTag />}
            <span>{isTemp ? "Crew temporal" : "Crew"} · {participants.length} {participants.length === 1 ? "integrante" : "integrantes"}</span>
          </p>
          {isTemp && chatInfo.event_title && <p className="text-[13px] text-white/50">{chatInfo.event_title}</p>}
        </div>

        {squadId && (
          <div className="flex gap-2.5">
            <Link href={`/crews/${squadId}`} onClick={onClose} className={TILE}>
              <Trophy className="size-5 text-[#D4FF00]" aria-hidden="true" /> Ranking
            </Link>
            <Link href={finderPath(squadId)} onClick={onClose} className={TILE}>
              <Radar className="size-5 text-[#D4FF00]" aria-hidden="true" /> Encontrar
            </Link>
            {chatInfo.event_id && (
              <Link href={`/events/${chatInfo.event_id}`} onClick={onClose} className={TILE}>
                <CalendarDays className="size-5 text-[#D4FF00]" aria-hidden="true" /> Evento
              </Link>
            )}
          </div>
        )}

        <section aria-labelledby="crew-info-links" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between px-1">
            <h4 id="crew-info-links" className="text-[13px] font-semibold text-white/60">Links y eventos</h4>
            {links.length > 0 && <span className="text-[13px] text-white/40 tabular-nums">{links.length}</span>}
          </div>
          <div className={SECTION}>
            {links.length === 0 ? (
              <p className="px-4 py-4 text-sm text-white/50">Cuando alguien mande un link o un evento, va a aparecer acá.</p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {visibleLinks.map((link) => {
                  const sender = link.senderId === meId ? "Vos" : byId.get(link.senderId)?.name?.split(/\s+/)[0] || "Integrante";
                  const when = link.timestamp ? dateFormat.format(new Date(link.timestamp)) : "";
                  const body = (
                    <>
                      <span className="size-10 shrink-0 rounded-xl bg-white/[0.06] flex items-center justify-center">
                        {link.kind === "event"
                          ? <CalendarDays className="size-5 text-[#D4FF00]" aria-hidden="true" />
                          : <Link2 className="size-5 text-white/70" aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1 flex flex-col">
                        <span className="text-[15px] text-white truncate">{link.label}</span>
                        <span className="text-xs text-white/45 truncate">{[link.kind === "event" ? "Evento" : null, sender, when].filter(Boolean).join(" · ")}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-white/30" aria-hidden="true" />
                    </>
                  );
                  return (
                    <li key={`${link.messageId}-${link.url}`}>
                      {link.internalPath ? (
                        <Link href={link.internalPath} onClick={onClose} className={ROW}>{body}</Link>
                      ) : (
                        <a href={link.url} target="_blank" rel="noopener noreferrer" className={ROW}>{body}</a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {links.length > LINKS_PREVIEW && (
              <button type="button" onClick={() => setShowAllLinks((v) => !v)} className="w-full px-4 py-3 border-t border-white/[0.06] text-left text-[15px] text-[#D4FF00]">
                {showAllLinks ? "Ver menos" : `Ver todos (${links.length})`}
              </button>
            )}
            {hasMoreMessages && (
              <button
                type="button"
                onClick={onLoadMore}
                disabled={isLoadingMore}
                className="w-full px-4 py-3 border-t border-white/[0.06] text-left text-[13px] text-white/50 disabled:opacity-60"
              >
                {isLoadingMore ? "Buscando en mensajes anteriores…" : "Buscar también en mensajes anteriores"}
              </button>
            )}
          </div>
        </section>

        <section aria-labelledby="crew-info-members" className="flex flex-col gap-2">
          <h4 id="crew-info-members" className="px-1 text-[13px] font-semibold text-white/60">
            {participants.length} {participants.length === 1 ? "integrante" : "integrantes"}
          </h4>
          <ul className={cn(SECTION, "divide-y divide-white/[0.06]")}>
            {members.map((member) => {
              const isMe = member.id === meId;
              const body = (
                <>
                  <Avatar src={member.avatarUrl} fallback={member.name || "U"} name={member.name} />
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className="text-[15px] font-medium text-white truncate">
                      {isMe ? "Vos" : member.name}
                      {member.isKycVerified && <VerifiedBadge className="ml-1" />}
                    </span>
                    {member.username && <span className="text-xs text-white/45 truncate">@{member.username}</span>}
                  </span>
                  {!isMe && member.username && <ChevronRight className="size-4 shrink-0 text-white/30" aria-hidden="true" />}
                </>
              );
              return (
                <li key={member.id}>
                  {!isMe && member.username ? (
                    <Link href={`/profile/${encodeURIComponent(member.username)}`} onClick={onClose} className={ROW}>{body}</Link>
                  ) : (
                    <div className={cn(ROW, "hover:bg-transparent active:bg-transparent")}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </GlassSheet>
  );
}
