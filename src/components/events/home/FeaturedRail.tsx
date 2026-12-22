"use client";

import "./home.css";
import * as React from "react";
import Link from "next/link";
import { useOpenEvent } from "@/hooks/useOpenEvent";
import { eventPath } from "@/lib/eventPath";
import { parseEventDate } from "@/lib/eventDays";
import type { Event } from "@/types/events";
import { EyeOff, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { featuredSwipeDismisses, featuredSwipeProgress } from "@/lib/eventDays";
import { haptic, prefersReducedMotion } from "@/lib/haptics";
import { isSponsored } from "@/lib/sponsoredEvents";
import { Poster, eventMeta } from "./EventHomeCards";

/**
 * Destacados que se achican con el scroll. Todo cuelga de `--p` (0 arriba, 1 colapsado), que pone la página en el
 * bloque fijo según cuánto se scrolleó: las tarjetas pasan de 224×282 a miniaturas de 52×52, la fecha y el texto se
 * desvanecen.
 *
 * "No me interesa", estilo Tinder: el primero se desliza a la izquierda (sale volando girado y el siguiente pasa a ser el
 * primero, y con él cambia el reflejo del fondo); todos tienen además una X (la forma de hacerlo en escritorio).
 *
 * Los patrocinados (`sponsoredPosition`) tienen un lugar fijo: no se descartan (sin X ni deslizar) y en el lugar de la X
 * llevan "Patrocinado".
 */
export const FEATURED_CARD = { width: 224, height: 282, thumb: 52 } as const;

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

const lerp = (from: number, to: number) => `calc(${from}px + ${to - from}px * var(--p, 0))`;

/** Lo que tarda el destacado descartado en irse (y los demás en correrse a su lugar). */
const DISMISS_MS = 320;
/** Cuánto hay que mantener apretado el primer destacado para "agarrarlo". */
const HOLD_MS = 280;

interface FeaturedCardProps {
  event: Event;
  priority: boolean;
  /** Solo el primero se puede deslizar (los demás se descartan con la X): así la fila sigue scrolleando con el dedo. */
  swipeable: boolean;
  onDismiss: (event: Event) => void;
}

/**
 * Tarjeta de destacado. Afuera, el lugar en la fila (`slot`): al descartarla su ancho y su espacio van a 0 y las de
 * atrás se corren. Adentro, la tarjeta, que es lo que se arrastra y sale volando girada, como en Tinder.
 */
function FeaturedCard({ event, priority, swipeable, onDismiss }: FeaturedCardProps) {
  const openEvent = useOpenEvent();
  const date = parseEventDate(event.date);
  const valid = !Number.isNaN(date.getTime());
  const { time, place } = eventMeta(event);
  const meta = [time, place].filter(Boolean).join(" · ");
  const sponsored = isSponsored(event);

  const slotRef = React.useRef<HTMLDivElement>(null);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const stampRef = React.useRef<HTMLSpanElement>(null);
  const gesture = React.useRef<{
    id: number;
    x: number;
    y: number;
    dx: number;
    lastX: number;
    lastT: number;
    velocity: number;
    locked: boolean;
    armed: boolean;
    /** Se mantuvo apretada antes de moverla ("agarrarla"): desde ahí el dedo es de la tarjeta, no del scroll. */
    held: boolean;
  } | null>(null);
  const holdTimer = React.useRef<number | null>(null);
  const suppressClick = React.useRef(false);
  const [leaving, setLeaving] = React.useState(false);

  const paint = (dx: number, animate: boolean) => {
    const card = cardRef.current;
    if (!card) return;
    const width = card.offsetWidth || FEATURED_CARD.width;
    // Hacia la derecha no pasa nada: se mueve poco, con resistencia, y vuelve.
    const shown = dx < 0 ? dx : dx * 0.2;
    const lift = gesture.current?.held ? 1.03 : 1;
    card.style.transition = animate ? "transform 320ms cubic-bezier(0.2, 0.9, 0.3, 1.15)" : "none";
    card.style.transform =
      shown === 0 && lift === 1 ? "" : `translate3d(${shown}px, 0, 0) rotate(${(shown / width) * 12}deg) scale(${lift})`;
    const progress = featuredSwipeProgress(dx, width);
    card.style.setProperty("--dismiss", String(progress));
    if (stampRef.current) {
      stampRef.current.style.transition = animate ? "opacity 200ms ease" : "none";
      stampRef.current.style.opacity = String(progress);
      stampRef.current.toggleAttribute("data-armed", progress >= 1);
    }
  };

  const clearHold = () => {
    if (holdTimer.current !== null) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  // Mientras la tarjeta está agarrada (o ya se arrastra) el dedo no scrollea la página: si no, en iOS mantener apretado
  // y después mover se lo quedaba el scroll y la tarjeta volvía sola. Solo escucha en esta tarjeta.
  React.useEffect(() => {
    const card = cardRef.current;
    if (!card || !swipeable) return;
    const onTouchMove = (e: TouchEvent) => {
      const g = gesture.current;
      if (g && (g.locked || g.held) && e.cancelable) e.preventDefault();
    };
    card.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => card.removeEventListener("touchmove", onTouchMove);
  }, [swipeable]);

  React.useEffect(() => clearHold, []);

  const dismiss = (velocity = 0) => {
    if (leaving) return;
    setLeaving(true);
    haptic("medium");
    const card = cardRef.current;
    const slot = slotRef.current;
    const reduced = prefersReducedMotion();
    if (card) {
      const width = card.offsetWidth || FEATURED_CARD.width;
      const distance = window.innerWidth + width;
      card.style.transition = reduced
        ? `opacity ${DISMISS_MS}ms ease`
        : `transform ${DISMISS_MS}ms cubic-bezier(0.4, 0, 0.9, 0.6), opacity ${DISMISS_MS}ms ease`;
      if (!reduced) card.style.transform = `translate3d(${-distance}px, ${velocity < -1 ? -10 : 18}px, 0) rotate(-22deg)`;
      card.style.opacity = reduced ? "0" : "0.6";
    }
    card?.style.setProperty("--dismiss", "1");
    if (stampRef.current) {
      stampRef.current.style.opacity = "1";
      stampRef.current.setAttribute("data-armed", "");
    }
    if (slot) {
      slot.style.transition = `width ${DISMISS_MS}ms cubic-bezier(0.3, 0, 0.2, 1), margin-right ${DISMISS_MS}ms cubic-bezier(0.3, 0, 0.2, 1)`;
      slot.style.width = "0px";
      slot.style.marginRight = `calc(-1 * ${lerp(12, 10)})`;
    }
    window.setTimeout(() => onDismiss(event), DISMISS_MS);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (!swipeable || leaving || !e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
    // Con la fila ya achicada (miniaturas) no se descarta nada.
    if (slotRef.current?.closest("[data-featured-collapsed]")) return;
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      dx: 0,
      lastX: e.clientX,
      lastT: e.timeStamp,
      velocity: 0,
      locked: false,
      armed: false,
      held: false,
    };
    suppressClick.current = false;
    clearHold();
    // Mantener apretado "agarra" la tarjeta: se levanta un poco y vibra, y después se decide hacia dónde llevarla.
    if (e.pointerType !== "mouse") {
      holdTimer.current = window.setTimeout(() => {
        holdTimer.current = null;
        const g = gesture.current;
        if (!g || g.locked) return;
        g.held = true;
        suppressClick.current = true;
        cardRef.current?.setPointerCapture?.(g.id);
        haptic("selection");
        paint(0, true);
      }, HOLD_MS);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.locked) {
      if (!g.held) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          clearHold();
          gesture.current = null; // Es un scroll de la página.
          return;
        }
        if (Math.abs(dx) < 8) return;
      } else if (Math.abs(dx) < 3) {
        return;
      }
      clearHold();
      g.locked = true;
      suppressClick.current = true;
      cardRef.current?.setPointerCapture?.(e.pointerId);
    }
    const dt = e.timeStamp - g.lastT;
    if (dt > 0) g.velocity = g.velocity * 0.4 + ((e.clientX - g.lastX) / dt) * 0.6;
    g.lastX = e.clientX;
    g.lastT = e.timeStamp;
    g.dx = dx;
    // Un toquecito al pasar la marca, como en Tinder.
    const width = cardRef.current?.offsetWidth || FEATURED_CARD.width;
    const armed = featuredSwipeProgress(dx, width) >= 1;
    if (armed !== g.armed) {
      g.armed = armed;
      if (armed) haptic("selection");
    }
    paint(dx, false);
  };

  const onPointerEnd = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    clearHold();
    gesture.current = null;
    if (!g.locked && !g.held) return;
    const width = cardRef.current?.offsetWidth || FEATURED_CARD.width;
    // Al soltar una tarjeta agarrada se decide solo por dónde quedó (no por la velocidad: el dedo pudo frenar a pensar).
    const velocity = g.held ? 0 : g.velocity;
    if (e.type !== "pointercancel" && g.locked && featuredSwipeDismisses(g.dx, velocity, width)) dismiss(velocity);
    else paint(0, true);
  };

  const dateLabel = valid ? `${WEEKDAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}` : "";

  return (
    <div
      ref={slotRef}
      className="relative shrink-0 snap-start"
      style={{ width: lerp(FEATURED_CARD.width, FEATURED_CARD.thumb), height: lerp(FEATURED_CARD.height, FEATURED_CARD.thumb) }}
    >
      <div
        ref={cardRef}
        className={cn("featured-card relative select-none [-webkit-touch-callout:none]", swipeable && "featured-card--swipe")}
        style={{
          width: lerp(FEATURED_CARD.width, FEATURED_CARD.thumb),
          height: lerp(FEATURED_CARD.height, FEATURED_CARD.thumb),
          borderRadius: lerp(18, 13),
          transformOrigin: "50% 110%",
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onContextMenu={swipeable ? (e) => e.preventDefault() : undefined}
      >
        <Link
          href={`${eventPath(event)}?origin=/events`}
          aria-label={[event.title, dateLabel, meta, sponsored ? "Patrocinado" : ""].filter(Boolean).join(", ")}
          draggable={false}
          onClickCapture={(e) => {
            if (suppressClick.current || leaving) {
              e.preventDefault();
              e.stopPropagation();
              suppressClick.current = false;
            }
          }}
          onClick={(e) => {
            if (!e.defaultPrevented) openEvent(event);
          }}
          className="absolute inset-0 block overflow-hidden rounded-[inherit] bg-[#16161A] outline-none focus-visible:shadow-[0_0_0_2px_var(--color-bg),0_0_0_4px_var(--color-accent)] active:scale-[0.98] transition-transform duration-[120ms] motion-reduce:transition-none"
        >
          <Poster event={event} priority={priority} sizes="224px" className="absolute inset-0" />
          <span aria-hidden="true" className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.1)] pointer-events-none" />
          {valid && (
            <span
              aria-hidden="true"
              className="home-glass-dark absolute top-2.5 left-2.5 min-w-[42px] px-2 pt-[7px] pb-[6px] rounded-[12px] flex flex-col items-center gap-[3px] text-[#F5F5F7]"
              style={{ opacity: "calc(1 - var(--p, 0) * 4)" }}
            >
              <span className="font-display text-[9px] leading-none tracking-[0.02em] text-white/75">{WEEKDAYS[date.getDay()]}</span>
              <span className="font-display text-[18px] leading-none tracking-[0.02em] tabular-nums">{date.getDate()}</span>
              <span className="font-display text-[9px] leading-none tracking-[0.02em] text-white/75">{MONTHS[date.getMonth()]}</span>
            </span>
          )}
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 pt-16 px-3.5 pb-3.5 flex flex-col gap-1 bg-gradient-to-b from-black/0 via-black/60 to-black/90"
            style={{ opacity: "calc(1 - var(--p, 0) * 3)" }}
          >
            <span className="text-[16px] font-bold leading-tight text-white truncate">{event.title}</span>
            {meta && <span className="text-[12px] leading-tight text-white/70 truncate">{meta}</span>}
          </span>
        </Link>
        {/* Mientras se arrastra el afiche se apaga y aparece la píldora de vidrio; al pasar la marca se pinta de lima. */}
        <span aria-hidden="true" className="featured-veil" />
        <span ref={stampRef} aria-hidden="true" className="featured-stamp" style={{ opacity: 0 }}>
          <EyeOff className="size-[15px]" strokeWidth={2.2} aria-hidden="true" />
          No me interesa
        </span>
        {sponsored ? (
          <span
            aria-hidden="true"
            className="home-glass-dark absolute top-2.5 right-2.5 h-[22px] px-2 rounded-full flex items-center text-[10px] font-semibold leading-none tracking-[0.02em] text-[#F5F5F7]/85 pointer-events-none"
            style={{ opacity: "calc(1 - var(--p, 0) * 4)" }}
          >
            Patrocinado
          </span>
        ) : (
          <button
            type="button"
            aria-label={`No me interesa: ${event.title}`}
            title="No me interesa"
            onClick={() => dismiss()}
            disabled={leaving}
            className="featured-dismiss home-glass-dark absolute top-2.5 right-2.5 size-8 rounded-full flex items-center justify-center text-[#F5F5F7]"
          >
            <X className="size-4" strokeWidth={2.4} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

function FeaturedSkeleton() {
  return (
    <span
      aria-hidden="true"
      className="block shrink-0 bg-[#16161A] animate-pulse"
      style={{ width: lerp(FEATURED_CARD.width, FEATURED_CARD.thumb), height: lerp(FEATURED_CARD.height, FEATURED_CARD.thumb), borderRadius: lerp(18, 13) }}
    />
  );
}

interface FeaturedRailProps {
  events: Event[];
  isLoading: boolean;
  /** Bloque del título: la página lo pliega con el scroll. */
  titleRef: React.Ref<HTMLDivElement>;
  /** "No me interesa" (deslizar el primero o tocar la X), cuando terminó de irse. */
  onDismiss: (event: Event) => void;
}

export function FeaturedRail({ events, isLoading, titleRef, onDismiss }: FeaturedRailProps) {
  return (
    <section aria-labelledby="events-featured">
      <div ref={titleRef} className="overflow-hidden">
        <h2 id="events-featured" className="m-0 pt-4 pb-1 font-display text-[22px] leading-none tracking-[0.02em] text-[#F5F5F7]">
          Destacados
        </h2>
      </div>
      <div className="-mx-5 md:-mx-6 flex items-center pt-3.5 pb-0">
        <div
          className="min-w-0 flex-1 flex items-center overflow-x-auto hide-scrollbar snap-x snap-mandatory scroll-pl-5 md:scroll-pl-6 pl-5 md:pl-6 pr-5 md:pr-6"
          style={{ gap: lerp(12, 10) }}
        >
          {isLoading && events.length === 0
            ? [0, 1, 2].map((i) => <FeaturedSkeleton key={i} />)
            : events.map((event, index) => (
                <FeaturedCard
                  key={event.id}
                  event={event}
                  priority={index < 2}
                  swipeable={index === 0 && !isSponsored(event)}
                  onDismiss={onDismiss}
                />
              ))}
        </div>
      </div>
    </section>
  );
}
