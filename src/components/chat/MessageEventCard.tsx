"use client";

import { useMemo, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useChatEvent } from "@/hooks/useChatEvent";
import { useOpenEvent } from "@/hooks/useOpenEvent";
import { cardDay, findEventLink, messageEventId, type ChatEventLink } from "@/lib/chatEventLink";
import { eventTime, parseEventDate } from "@/lib/eventDays";
import { eventPath } from "@/lib/eventPath";
import { rememberLoadedFlyer } from "@/lib/flyerRatio";
import { cn, isValidImageUrl } from "@/lib/utils";
import type { Event } from "@/types/events";

interface MessageBodyProps {
  content: string;
  metadata: unknown;
  /** Burbuja propia (lima): la tarjeta va con textos oscuros. */
  isMe: boolean;
  /** Cómo se dibuja el texto del mensaje, con sus links. */
  children: (text: string) => ReactNode;
}

/**
 * El contenido de una burbuja: si el mensaje trae un link a un evento de root, el texto sin la URL y la tarjeta del
 * evento abajo. Si el evento no se encuentra, el mensaje queda con el link, como siempre.
 */
export function MessageBody({ content, metadata, isMe, children }: MessageBodyProps) {
  const link = useMemo(
    () => findEventLink(content, typeof window === "undefined" ? undefined : window.location.host),
    [content],
  );
  if (!link) return children(content);
  return (
    <MessageWithEvent content={content} link={link} eventId={messageEventId(metadata)} isMe={isMe}>
      {children}
    </MessageWithEvent>
  );
}

function MessageWithEvent({ content, link, eventId, isMe, children }: Omit<MessageBodyProps, "metadata"> & { link: ChatEventLink; eventId: string | null }) {
  const event = useChatEvent(eventId ?? link.slug);
  if (event === null) return children(content);
  return (
    <>
      {link.text && children(link.text)}
      {/* El ancho mínimo es fijo y el título no lo estira: el skeleton y la tarjeta miden lo mismo. */}
      <div className="mt-2 first:mt-0 min-w-[min(256px,calc(85vw-62px))]">
        {event ? <EventCard event={event} suffix={link.suffix} isMe={isMe} /> : <EventCardSkeleton isMe={isMe} />}
      </div>
    </>
  );
}

const cardClass = (isMe: boolean) =>
  cn(
    "flex w-0 min-w-full items-center gap-3 rounded-[14px] p-2",
    isMe ? "bg-[rgba(10,11,13,0.10)]" : "bg-[rgba(255,255,255,0.05)] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.08)]",
  );

function EventCard({ event, suffix, isMe }: { event: Event; suffix: string; isMe: boolean }) {
  const openEvent = useOpenEvent();
  const meta = [cardDay(parseEventDate(event.date)), eventTime(event.date), event.location?.trim()].filter(Boolean).join(" · ");
  return (
    <Link
      href={`${eventPath(event)}${suffix}`}
      onClick={() => openEvent(event)}
      draggable={false}
      aria-label={`Ver evento: ${[event.title, meta].filter(Boolean).join(", ")}`}
      className={cn(
        cardClass(isMe),
        "transition-transform duration-[120ms] active:scale-[0.98] motion-reduce:transition-none focus-visible:outline-2",
        isMe ? "focus-visible:outline-black" : "focus-visible:outline-accent",
      )}
    >
      <Flyer key={event.cinematicBannerUrl} event={event} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-[15px] font-bold leading-5", isMe ? "text-[#0A0B0D]" : "text-[#F5F5F7]")}>{event.title}</span>
        <span className={cn("block truncate text-[13px] font-normal leading-[18px]", isMe ? "text-[rgba(10,11,13,0.7)]" : "text-[rgba(245,245,247,0.6)]")}>
          {meta}
        </span>
      </span>
    </Link>
  );
}

/** El flyer en 50×50; sin flyer (o si no carga), la inicial del evento sobre gris. */
function Flyer({ event }: { event: Event }) {
  const [failed, setFailed] = useState(false);
  const src = isValidImageUrl(event.cinematicBannerUrl) ? event.cinematicBannerUrl.trim() : null;
  return (
    <span aria-hidden="true" className="relative flex size-[50px] shrink-0 items-center justify-center overflow-hidden rounded-[9px] bg-[#2A2A2E] text-xl font-bold text-[#AEAEB2]">
      {src && !failed ? (
        <Image
          src={src}
          alt=""
          fill
          sizes="50px"
          draggable={false}
          className="object-cover"
          onLoad={(e) => rememberLoadedFlyer(src, e.currentTarget)}
          onError={() => setFailed(true)}
        />
      ) : (
        Array.from(event.title.trim())[0]?.toUpperCase()
      )}
    </span>
  );
}

function EventCardSkeleton({ isMe }: { isMe: boolean }) {
  const tone = isMe ? "bg-black/15" : "bg-white/10";
  return (
    <div role="status" aria-label="Cargando evento" className={cardClass(isMe)}>
      <span className={cn("size-[50px] shrink-0 animate-pulse rounded-[9px]", tone)} />
      <span className="flex h-[38px] min-w-0 flex-1 animate-pulse flex-col justify-center gap-2">
        <span className={cn("h-3.5 w-3/5 rounded", tone)} />
        <span className={cn("h-3 w-4/5 rounded", tone)} />
      </span>
    </div>
  );
}
