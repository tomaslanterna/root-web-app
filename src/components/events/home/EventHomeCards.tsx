"use client";

import "./home.css";
import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { Check, Plus } from "lucide-react";
import { useLongPress } from "@/hooks/useLongPress";
import { useOpenEvent } from "@/hooks/useOpenEvent";
import { cn, isValidImageUrl } from "@/lib/utils";
import { rememberLoadedFlyer } from "@/lib/flyerRatio";
import { eventPath } from "@/lib/eventPath";
import { eventTime, formatCount, socialLine } from "@/lib/eventDays";
import type { Event, EventFollowedPerson } from "@/types/events";

/** Lo que necesita el menú de mantener apretado: el evento y dónde estaba la tarjeta. */
export type OpenEventMenu = (event: Event, anchor: DOMRect) => void;

interface CardProps {
  event: Event;
  onToggleGoing: (event: Event) => void;
  onOpenMenu: OpenEventMenu;
  /** Imagen con prioridad (los primeros de la pantalla). */
  priority?: boolean;
  /** Tarjeta abierta en el menú: se esconde detrás de la vista previa. */
  hidden?: boolean;
  /** Pantalla a la que vuelve el evento si no hay historial. */
  origin?: string;
}

const href = (event: Event, origin = "/events") => `${eventPath(event)}?origin=${origin}`;

export function posterSrc(event: Event): string | null {
  return isValidImageUrl(event.cinematicBannerUrl) ? event.cinematicBannerUrl.trim() : null;
}

/** "23:00 · Lugar". */
export function eventMeta(event: Event): { time: string; place: string } {
  return { time: eventTime(event.date), place: event.location?.trim() ?? "" };
}

/** Afiche con carga diferida y fondo #16161A mientras carga (o si no hay imagen). */
export function Poster({
  event,
  sizes,
  priority = false,
  className,
}: {
  event: Event;
  sizes: string;
  priority?: boolean;
  className?: string;
}) {
  const src = posterSrc(event);
  return (
    <span className={cn("relative block overflow-hidden bg-[#16161A]", className)}>
      {/* key: con otra imagen el estado de carga arranca de cero. */}
      {src && <PosterImage key={src} src={src} sizes={sizes} priority={priority} />}
    </span>
  );
}

function PosterImage({ src, sizes, priority }: { src: string; sizes: string; priority: boolean }) {
  const [failed, setFailed] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  if (failed) return null;
  return (
    <Image
      src={src}
      alt=""
      fill
      sizes={sizes}
      priority={priority}
      loading={priority ? "eager" : "lazy"}
      quality={70}
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      onLoad={(e) => {
        setLoaded(true);
        // Proporción e imagen ya descargada: el detalle se arma y muestra el flyer sin esperar a la red.
        rememberLoadedFlyer(src, e.currentTarget);
      }}
      className={cn(
        "object-cover object-center transition-opacity duration-300 motion-reduce:transition-none select-none",
        loaded ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

function initials(name: string) {
  return name.trim().charAt(0).toUpperCase() || "·";
}

/** Avatares superpuestos de personas que seguís (hasta 3). */
export function AvatarStack({ people, size, overlap }: { people: EventFollowedPerson[]; size: number; overlap: number }) {
  return (
    <span className="flex items-center" aria-hidden="true">
      {people.slice(0, 3).map((person, index) => (
        <span
          key={person.id || index}
          className="relative shrink-0 rounded-full overflow-hidden bg-[#2A2A2E] text-[#F5F5F7] flex items-center justify-center font-semibold shadow-[0_0_0_1.5px_#0A0A0D]"
          style={{ width: size, height: size, marginLeft: index === 0 ? 0 : -overlap, fontSize: Math.round(size * 0.45), zIndex: 3 - index }}
        >
          {isValidImageUrl(person.avatarUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={person.avatarUrl!.trim()} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          ) : (
            initials(person.name)
          )}
        </span>
      ))}
    </span>
  );
}

/** Long press (celular) y clic derecho (escritorio) abren el menú; el toque simple sigue el link. */
function useCardPress(event: Event, onOpenMenu: OpenEventMenu) {
  const ref = React.useRef<HTMLDivElement>(null);
  const lastPointer = React.useRef<string>("mouse");
  const open = React.useCallback(() => {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) onOpenMenu(event, rect);
  }, [event, onOpenMenu]);
  const press = useLongPress({ onLongPress: open });
  return {
    ref,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        lastPointer.current = e.pointerType;
        press.onPointerDown(e);
      },
      onPointerMove: press.onPointerMove,
      onPointerUp: press.onPointerUp,
      onPointerCancel: press.onPointerCancel,
      // En captura: así el click que llega al soltar un "mantener" no llega al link.
      onClickCapture: press.onClick,
      onContextMenu: (e: React.MouseEvent) => {
        e.preventDefault();
        // En el celular el "mantener" ya lo abrió; con mouse es el clic derecho.
        if (lastPointer.current === "mouse") open();
      },
    },
  };
}

/** Círculo de 32px sobre el afiche (área táctil de 44px). */
function VoyCircle({ event, onToggleGoing }: { event: Event; onToggleGoing: (event: Event) => void }) {
  const going = event.userRsvp === "going";
  return (
    <button
      type="button"
      aria-pressed={going}
      aria-label={going ? `Ya vas a ${event.title}. Quitar Voy` : `Voy a ${event.title}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggleGoing(event);
      }}
      className="absolute top-1 right-1 z-10 size-11 flex items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span
        className={cn(
          "size-8 rounded-full flex items-center justify-center transition-[background-color,transform] duration-200 active:scale-90 motion-reduce:transition-none",
          going ? "bg-accent text-[#0A0A0D]" : "home-glass-dark text-white",
        )}
      >
        {going ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" />}
      </span>
    </button>
  );
}

/** Vista Afiches: afiche 169×212 con Voy arriba a la derecha y amigos abajo a la izquierda; nombre y "hora · lugar". */
function EventPosterCardBase({ event, onToggleGoing, onOpenMenu, priority, hidden, origin }: CardProps) {
  const { ref, handlers } = useCardPress(event, onOpenMenu);
  const openEvent = useOpenEvent();
  const { time, place } = eventMeta(event);
  const meta = [time, place].filter(Boolean).join(" · ");
  const friends = (event.followedGoing ?? []).slice(0, 3);

  return (
    <div
      ref={ref}
      {...handlers}
      className={cn("relative select-none [-webkit-touch-callout:none]", hidden && "invisible")}
    >
      <Link
        href={href(event, origin)}
        onClick={() => openEvent(event)}
        draggable={false}
        aria-label={[event.title, meta].filter(Boolean).join(", ")}
        className="group flex flex-col gap-2 outline-none active:scale-[0.98] transition-transform duration-[120ms] motion-reduce:transition-none"
      >
        <span className="relative block rounded-[16px] overflow-hidden group-focus-visible:shadow-[0_0_0_2px_var(--color-bg),0_0_0_4px_var(--color-accent)]">
          <Poster event={event} priority={priority} sizes="(max-width: 767px) 46vw, (max-width: 1279px) 30vw, 240px" className="aspect-[169/212] w-full" />
          <span aria-hidden="true" className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.1)] pointer-events-none" />
          {friends.length > 0 && (
            <span className="home-glass-dark absolute left-2 bottom-2 rounded-full p-[3px]">
              <AvatarStack people={friends} size={20} overlap={6} />
            </span>
          )}
        </span>
        <span className="flex flex-col gap-0.5 px-0.5">
          <span className="text-[14px] font-semibold leading-tight text-[#F5F5F7] truncate">{event.title}</span>
          {meta && <span className="text-[12px] leading-tight text-[#8E8E93] truncate">{meta}</span>}
        </span>
      </Link>
      <VoyCircle event={event} onToggleGoing={onToggleGoing} />
    </div>
  );
}

/** Línea social de Agenda: "Vale, Nico y 2 más" o "9 van". */
export function SocialText({ event, suffix = "" }: { event: Event; suffix?: string }) {
  const line = socialLine(event.followedGoing, event.goingCount);
  if (!line) return null;
  if (line.kind === "count") {
    return (
      <span className="text-[13px] text-[#AEAEB2] truncate">
        <span className="tabular-nums">{formatCount(line.total)}</span> {line.total === 1 ? "va" : "van"}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 min-w-0">
      <AvatarStack people={(event.followedGoing ?? []).slice(0, 3)} size={14} overlap={4} />
      <span className="text-[13px] text-[#AEAEB2] truncate">
        <b className="font-semibold text-[#F5F5F7]">{line.names.join(", ")}</b>
        {line.more > 0 && (
          <>
            {" "}y <span className="tabular-nums">{formatCount(line.more)}</span> más
          </>
        )}
        {suffix}
      </span>
    </span>
  );
}

/** Contenido de una fila de Agenda (también se usa en la vista previa del menú). */
export function AgendaRowContent({ event, priority, trailing }: { event: Event; priority?: boolean; trailing: React.ReactNode }) {
  const { time, place } = eventMeta(event);
  return (
    <>
      <Poster event={event} priority={priority} sizes="48px" className="w-12 h-[60px] rounded-[8px] shrink-0" />
      <span className="min-w-0 flex-1 flex flex-col gap-[3px]">
        <span className="text-[15px] font-semibold leading-tight text-[#F5F5F7] truncate">{event.title}</span>
        {(time || place) && (
          <span className="text-[13px] leading-tight text-[#AEAEB2] truncate">
            {time && <b className="font-semibold text-[#F5F5F7] tabular-nums">{time}</b>}
            {time && place && " · "}
            {place}
          </span>
        )}
        <SocialText event={event} />
      </span>
      {trailing}
    </>
  );
}

/** Pastilla "Voy" de 28px (área táctil de 44px). */
export function VoyPill({ event, onToggleGoing }: { event: Event; onToggleGoing: (event: Event) => void }) {
  const going = event.userRsvp === "going";
  return (
    <button
      type="button"
      aria-pressed={going}
      aria-label={going ? `Ya vas a ${event.title}. Quitar Voy` : `Voy a ${event.title}`}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggleGoing(event);
      }}
      className="pointer-events-auto relative z-10 shrink-0 h-11 -my-2 flex items-center focus-visible:outline-2 focus-visible:outline-accent rounded-full"
    >
      <span
        className={cn(
          "h-7 px-3 rounded-full flex items-center gap-1 text-[14px] font-semibold transition-[background-color,transform] duration-200 active:scale-95 motion-reduce:transition-none",
          going ? "bg-accent text-[#0A0A0D]" : "bg-white/[0.12] text-[#F5F5F7]",
        )}
      >
        {going && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
        Voy
      </span>
    </button>
  );
}

/** Vista Agenda: fila de 76px con el afiche desenfocado de fondo. */
function EventAgendaRowBase({ event, onToggleGoing, onOpenMenu, priority, hidden }: CardProps) {
  const { ref, handlers } = useCardPress(event, onOpenMenu);
  const openEvent = useOpenEvent();
  const src = posterSrc(event);
  const { time, place } = eventMeta(event);

  return (
    <div ref={ref} {...handlers} className={cn("agenda-row select-none [-webkit-touch-callout:none]", hidden && "invisible")}>
      {src && (
        // Imagen chiquita: desenfocada no hace falta más resolución.
        <Image
          src={src}
          alt=""
          fill
          sizes="64px"
          quality={40}
          loading="lazy"
          draggable={false}
          className="agenda-row__bg object-cover"
          aria-hidden="true"
          // Proporción e imagen ya descargada, para que el detalle no tenga que esperar a la red para armarse.
          onLoad={(e) => rememberLoadedFlyer(src, e.currentTarget)}
        />
      )}
      <Link
        href={href(event)}
        onClick={() => openEvent(event)}
        draggable={false}
        aria-label={[event.title, time, place].filter(Boolean).join(", ")}
        className="absolute inset-0 rounded-[14px] outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-accent)] active:bg-white/[0.04]"
      />
      {/* El texto no intercepta el toque: todo abre el evento salvo "Voy". */}
      <div className="relative h-full flex items-center gap-3 pl-2 pr-3 pointer-events-none">
        <AgendaRowContent event={event} priority={priority} trailing={<VoyPill event={event} onToggleGoing={onToggleGoing} />} />
      </div>
    </div>
  );
}

/** En React.memo: al tocar "Voy" o abrir el menú de una tarjeta, las demás no se vuelven a dibujar. */
export const EventPosterCard = React.memo(EventPosterCardBase);
export const EventAgendaRow = React.memo(EventAgendaRowBase);
