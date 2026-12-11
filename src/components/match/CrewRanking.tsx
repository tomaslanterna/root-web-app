"use client";

import "./crew-ranking.css";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Lock, UserPlus } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { DancerFigureIcon } from "@/components/ui/DancerIcon";
import { initialsOf } from "@/components/match/CrewMonogram";
import { cn } from "@/lib/utils";
import {
  formatSteps,
  membersLabel,
  rankingName,
  type CrewRankingEntry,
} from "@/lib/crewRanking";

/*
 * Pantalla de crew estilo Apple: grises de iOS sobre el fondo de root, lima solo para el 1º y lo propio.
 * Valores del diseño (design/crew-ranking): tarjetas #16161A, texto secundario #8E8E93, separadores 0.5px.
 */
export const CARD = "bg-[#16161A]";
export const MUTED = "text-[#8E8E93]";
const DISPLAY = "font-display [font-stretch:115%]";
const HAIRLINE = "border-[rgba(255,255,255,0.08)] [border-width:0_0_0.5px_0]";
const AVATAR_FALLBACK_BG = "bg-[linear-gradient(180deg,#5C5C62,#3A3A3F)] border-0 text-[#F5F5F7]";

/** Botón redondo de 44px de la barra superior (volver, invitar, chat). */
export const CIRCLE_BUTTON =
  "size-11 shrink-0 rounded-full bg-white/[0.08] text-[#F5F5F7] flex items-center justify-center hover:bg-white/[0.14] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function PersonAvatar({
  entry,
  className,
  text = "text-[11px]",
  style,
}: {
  entry: CrewRankingEntry;
  className: string;
  text?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={cn("relative inline-flex shrink-0 rounded-full", className)} style={style}>
      <Avatar
        src={entry.avatarUrl}
        fallback={initialsOf(entry.name || entry.username || "?")}
        name={entry.name || entry.username}
        className={cn("size-full", AVATAR_FALLBACK_BG, text)}
      />
    </span>
  );
}

/** Foto de la crew 60×60; sin foto, iniciales sobre degradé oscuro. */
export function CrewPhoto({ name, imageUrl }: { name: string; imageUrl?: string }) {
  if (imageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={imageUrl} alt="" className="size-[60px] shrink-0 rounded-[18px] object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn(DISPLAY, "size-[60px] shrink-0 rounded-[18px] text-[22px] text-[#F5F5F7] flex items-center justify-center")}
      style={{
        backgroundImage: "linear-gradient(180deg,#2A3A40,#151D21)",
        boxShadow: "inset 0 0 0 0.5px rgba(255,255,255,0.12)",
      }}
    >
      {initialsOf(name)}
    </span>
  );
}

export function CrewHeading({ name, isPublic, memberCount }: { name: string; isPublic: boolean; memberCount: number }) {
  return (
    <div className="flex items-center gap-4">
      <CrewPhoto name={name} />
      <div className="min-w-0 flex flex-col gap-1.5">
        <h1 className={cn(DISPLAY, "m-0 text-[26px] text-[#F5F5F7] break-words")}>{name}</h1>
        <span className={cn("flex items-center gap-1.5 text-[15px]", MUTED)}>
          {!isPublic && <Lock className="size-[14px] shrink-0" aria-hidden="true" />}
          {isPublic ? "Pública" : "Privada"} · <span className="tabular-nums">{membersLabel(memberCount)}</span>
        </span>
      </div>
    </div>
  );
}

export type RankingTab = "allTime" | "event";

/** Control segmentado de iOS a todo el ancho. */
export function RankingSegmented({ value, onChange }: { value: RankingTab; onChange: (tab: RankingTab) => void }) {
  return (
    <div
      role="group"
      aria-label="Tipo de ranking"
      className="relative -my-1.5 py-1.5"
    >
      <div className="h-8 p-[2px] rounded-[9px] bg-[rgba(118,118,128,0.22)] grid grid-cols-2">
        {(["allTime", "event"] as const).map((tab) => {
          const active = value === tab;
          return (
            <button
              key={tab}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(tab)}
              // El riel mide 32px; el área táctil se extiende arriba y abajo hasta 44px.
              className={cn(
                "relative h-7 rounded-[7px] text-[13px] font-semibold transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-accent",
                "before:absolute before:inset-x-0 before:-inset-y-2 before:content-['']",
                active ? "bg-[#3A3A3F] text-[#F5F5F7] shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)]" : `${MUTED} hover:text-[#F5F5F7]`,
              )}
            >
              {tab === "allTime" ? "General" : "Por evento"}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Tarjeta de contexto de "General": total de pasos y noches. Mismo alto (60) que el selector de evento. */
export function GeneralContextCard({ total, nights }: { total: string; nights: string }) {
  return (
    <div className={cn(CARD, "h-[60px] px-2.5 rounded-[14px] flex items-center gap-3")}>
      <span className="size-10 shrink-0 rounded-[10px] bg-accent/12 text-accent flex items-center justify-center">
        <DancerFigureIcon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex flex-col">
        <span className="text-[15px] font-semibold text-[#F5F5F7] truncate tabular-nums">{total}</span>
        <span className={cn("text-[13px] truncate", MUTED)}>{nights}</span>
      </span>
    </div>
  );
}

export interface EventOption {
  id: string;
  title: string;
  imageUrl: string;
  dateLabel: string;
  upcoming: boolean;
  /** Ya formateado ("6.355 pasos de la crew"); vacío si no hay pasos. */
  stepsLabel: string;
}

function EventSubtitle({ option }: { option: EventOption }) {
  return (
    <span className={cn("flex items-center gap-1.5 text-[13px] truncate", MUTED)}>
      {option.upcoming && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />}
      <span className="truncate tabular-nums">
        {option.dateLabel}
        {option.upcoming ? " · Próximo" : option.stepsLabel ? ` · ${option.stepsLabel}` : " · Finalizado"}
      </span>
    </span>
  );
}

function EventPoster({ url }: { url: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-10 shrink-0 rounded-[8px] bg-white/[0.06] bg-cover bg-center"
      style={{ backgroundImage: `url(${url})` }}
    />
  );
}

const SWIPE_THRESHOLD = 56;

/**
 * "Por evento": los eventos de la crew como una pila de tarjetas (estilo pila de widgets / Wallet). Se ve la de
 * arriba y asoman los bordes de las de atrás. Deslizando a los costados pasa a la siguiente (o a la anterior) y el
 * ranking cambia a ese evento. En escritorio y con teclado: flechas.
 */
export function EventSelector({
  option,
  options,
  onSelect,
}: {
  option: EventOption | null;
  options: EventOption[];
  onSelect: (id: string) => void;
}) {
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [enterFrom, setEnterFrom] = useState<"left" | "right" | null>(null);
  const start = useRef<{ x: number; y: number; id: number; horizontal: boolean | null } | null>(null);

  if (!option) {
    return (
      <div className={cn(CARD, "h-[60px] px-2.5 rounded-[14px] flex items-center gap-3")}>
        <span className="size-10 shrink-0 rounded-[8px] bg-white/[0.06]" aria-hidden="true" />
        <span className="min-w-0 flex flex-col">
          <span className="text-[15px] font-semibold text-[#F5F5F7] truncate">Sin eventos todavía</span>
          <span className={cn("text-[13px] truncate", MUTED)}>Asociá uno para ver su ranking</span>
        </span>
      </div>
    );
  }

  const index = Math.max(0, options.findIndex((o) => o.id === option.id));
  const count = options.length;
  const behind = Math.min(2, count - 1);
  const go = (step: 1 | -1) => {
    const next = index + step;
    if (next < 0 || next >= count) return;
    setEnterFrom(step === 1 ? "right" : "left");
    onSelect(options[next].id);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (count < 2) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, horizontal: null };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (s.horizontal === null && Math.abs(mx) + Math.abs(my) > 8) {
      s.horizontal = Math.abs(mx) > Math.abs(my);
      if (s.horizontal) {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDragging(true);
      }
    }
    if (!s.horizontal) return;
    // En las puntas la tarjeta se resiste, como en iOS.
    const atEdge = (mx > 0 && index === 0) || (mx < 0 && index === count - 1);
    setDx(atEdge ? mx / 4 : mx);
  };
  const onPointerEnd = () => {
    const s = start.current;
    start.current = null;
    if (!s?.horizontal) return;
    setDragging(false);
    const moved = dx;
    setDx(0);
    if (moved <= -SWIPE_THRESHOLD) go(1);
    else if (moved >= SWIPE_THRESHOLD) go(-1);
  };

  return (
    <div
      role="group"
      aria-roledescription="carrusel"
      aria-label="Eventos de la crew"
      tabIndex={count > 1 ? 0 : undefined}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
      className="relative h-[72px] rounded-[14px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {/* Bordes de las tarjetas de atrás: asoman abajo, más angostas, para que se note que hay más. */}
      {Array.from({ length: behind }, (_, i) => behind - i).map((depth) => (
        <span
          key={depth}
          aria-hidden="true"
          className={cn(
            "absolute inset-x-0 top-0 h-[60px] rounded-[14px] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.08)]",
            depth === 1 ? "bg-[#24242A]" : "bg-[#1C1C21]",
          )}
          style={{ transform: `translateY(${depth * 6}px) scaleX(${1 - depth * 0.05})` }}
        />
      ))}
      <div
        key={option.id}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onAnimationEnd={() => setEnterFrom(null)}
        className={cn(
          CARD,
          "crew-stack-card absolute inset-x-0 top-0 h-[60px] px-2.5 rounded-[14px] flex items-center gap-3 touch-pan-y select-none shadow-[0_6px_18px_rgba(0,0,0,0.35),inset_0_0_0_0.5px_rgba(255,255,255,0.06)]",
          !dragging && "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
          enterFrom === "right" && "crew-stack-in-right",
          enterFrom === "left" && "crew-stack-in-left",
          count > 1 && "cursor-grab active:cursor-grabbing",
        )}
        style={{ transform: dx ? `translateX(${dx}px) rotate(${dx / 40}deg)` : undefined }}
      >
        <EventPoster url={option.imageUrl} />
        <span className="flex-1 min-w-0 flex flex-col" aria-live="polite">
          <span className="text-[15px] font-semibold text-[#F5F5F7] truncate">{option.title}</span>
          <EventSubtitle option={option} />
        </span>
        {count > 1 && (
          <span className="shrink-0 flex items-center">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={index === 0}
              aria-label="Evento anterior"
              className={cn("hidden md:flex size-8 items-center justify-center rounded-full hover:bg-white/[0.08] disabled:opacity-30", MUTED)}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <span className={cn("px-1 text-[12px] tabular-nums", MUTED)}>
              {index + 1}/{count}
            </span>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={index === count - 1}
              aria-label="Evento siguiente"
              className={cn("hidden md:flex size-8 items-center justify-center rounded-full hover:bg-white/[0.08] disabled:opacity-30", MUTED)}
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
    </div>
  );
}

export interface SheetAction {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
}

/** Hoja de "Invitar a la crew" (mismo estilo que "Nuevo chat"): invitar amigos y compartir el link. */
export function CrewActionsSheet({
  isOpen,
  onClose,
  title,
  actions,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  actions: SheetAction[];
}) {
  return (
    <GlassSheet open={isOpen} onClose={onClose} title={title}>
      <ul role="menu" aria-label={title} className="m-0 p-0 list-none flex flex-col gap-1">
        {actions.map((action) => (
          <li key={action.id} role="none">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onClose();
                action.onSelect();
              }}
              className="w-full h-14 px-2.5 rounded-[14px] flex items-center gap-3 text-left text-[16px] font-semibold text-[#F5F5F7] hover:bg-white/[0.06] active:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span aria-hidden="true" className="size-10 shrink-0 rounded-full bg-white/[0.08] text-accent shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)] flex items-center justify-center">
                {action.icon}
              </span>
              {action.label}
            </button>
          </li>
        ))}
      </ul>
    </GlassSheet>
  );
}

function stepsText(steps: number) {
  return steps > 0 ? formatSteps(steps) : "—";
}

const PODIUM = {
  1: { avatar: "size-20", step: "h-[72px] bg-[linear-gradient(180deg,rgba(212,255,0,0.22),rgba(212,255,0,0))]", num: "text-accent", steps: "text-accent" },
  2: { avatar: "size-16", step: "h-[52px] bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0))]", num: MUTED, steps: MUTED },
  3: { avatar: "size-16", step: "h-10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0))]", num: MUTED, steps: MUTED },
} as const;

/** Podio 2 · 1 · 3 alineado abajo, con escalones que se desvanecen (sin bloques sólidos). */
export function CrewPodium({ top, label }: { top: CrewRankingEntry[]; label: string }) {
  // Visualmente 2 · 1 · 3; en el DOM (y para el lector) va en orden 1, 2, 3.
  const order = [1, 0, 2];
  return (
    <ol aria-label={label} className="m-0 p-0 list-none grid grid-cols-3 gap-2.5 items-end">
      {top.slice(0, 3).map((entry, index) => {
        const place = (index + 1) as 1 | 2 | 3;
        const style = PODIUM[place];
        return (
          <li
            key={entry.userId}
            className="min-w-0 flex flex-col items-center"
            style={{ order: order.indexOf(index) }}
            aria-label={`${place}º, ${rankingName(entry)}, ${entry.steps > 0 ? `${formatSteps(entry.steps)} pasos` : "sin pasos"}`}
          >
            <Link
              href={entry.username ? `/profile/${entry.username}` : "#"}
              className="w-full min-w-0 flex flex-col items-center rounded-[14px] focus-visible:outline-2 focus-visible:outline-accent"
            >
              <PersonAvatar
                entry={entry}
                className={style.avatar}
                text={place === 1 ? "text-[24px]" : "text-[20px]"}
                style={place === 1 ? { boxShadow: "0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-accent)" } : undefined}
              />
              <span className="mt-2.5 max-w-full text-[14px] font-semibold text-[#F5F5F7] truncate">{rankingName(entry)}</span>
              <span className={cn("mt-0.5 text-[15px] font-semibold tabular-nums", style.steps)}>{stepsText(entry.steps)}</span>
              <span aria-hidden="true" className={cn("mt-2.5 w-full rounded-t-[14px] flex justify-center pt-2", style.step)}>
                <span className={cn(DISPLAY, "text-[22px] leading-none", style.num)}>{place}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Lista desde el 4º puesto (o todos, si no hay podio), en una sola tarjeta. */
export function CrewRankList({
  entries,
  start,
  meId,
  label,
}: {
  entries: CrewRankingEntry[];
  start: number;
  meId?: string;
  label: string;
}) {
  return (
    <ol start={start} aria-label={label} className={cn(CARD, "m-0 p-0 list-none rounded-2xl overflow-hidden")}>
      {entries.map((entry, i) => {
        const isMe = !!meId && entry.userId === meId;
        const last = i === entries.length - 1;
        return (
          <li key={entry.userId}>
            <Link
              href={entry.username ? `/profile/${entry.username}` : "#"}
              className="h-[52px] pl-4 flex items-center gap-3 hover:bg-white/[0.04] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            >
              <span className={cn("w-5 shrink-0 text-[15px] tabular-nums text-center", MUTED)}>{start + i}</span>
              <PersonAvatar entry={entry} className="size-8" />
              {/* El separador arranca después de la foto, como en iOS. */}
              <span className={cn("flex-1 min-w-0 h-full pr-4 flex items-center gap-2", !last && HAIRLINE)}>
                <span className="min-w-0 text-[16px] text-[#F5F5F7] truncate">{rankingName(entry)}</span>
                {isMe && (
                  <span className="shrink-0 h-[18px] px-1.5 rounded-[4px] bg-accent text-[#0A0A0D] font-mono text-[10px] font-semibold flex items-center">
                    VOS
                  </span>
                )}
                <span className={cn("ml-auto shrink-0 text-[16px] font-semibold tabular-nums", entry.steps > 0 ? "text-[#F5F5F7]" : MUTED)}>
                  {stepsText(entry.steps)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

/** Estado vacío: sin podio ni ceros. Fotos apiladas de la crew e invitar. */
export function CrewRankingEmpty({
  title,
  text,
  members,
  memberCount,
  onInvite,
}: {
  title: string;
  text: string;
  members: CrewRankingEntry[];
  memberCount: number;
  onInvite?: () => void;
}) {
  return (
    <div className="flex flex-col">
      <div className="pt-6 pb-7 flex flex-col items-center text-center">
        <span className="size-16 rounded-full bg-accent/12 text-accent flex items-center justify-center">
          <DancerFigureIcon className="size-7" aria-hidden="true" />
        </span>
        <h3 className="mt-4 mb-0 text-[22px] font-bold text-[#F5F5F7]">{title}</h3>
        <p className={cn("mt-2 mb-0 max-w-[320px] text-[15px] leading-snug", MUTED)}>{text}</p>
      </div>
      <div className={cn(CARD, "h-[60px] px-3.5 rounded-[14px] flex items-center gap-3")}>
        <span className="flex shrink-0" aria-hidden="true">
          {members.slice(0, 4).map((m, i) => (
            <PersonAvatar
              key={m.userId}
              entry={m}
              className={cn("size-8", i > 0 && "-ml-1.5")}
              style={{ boxShadow: "0 0 0 2px #16161A", zIndex: 4 - i }}
            />
          ))}
        </span>
        <span className="text-[15px] text-[#F5F5F7] tabular-nums">{membersLabel(memberCount)} en la crew</span>
      </div>
      {onInvite && (
        <button
          type="button"
          onClick={onInvite}
          className="mt-4 h-[52px] w-full rounded-[26px] bg-accent text-on-accent text-[16px] font-semibold flex items-center justify-center gap-2 hover:bg-accent-hover transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <UserPlus className="size-5" aria-hidden="true" /> Invitar a la crew
        </button>
      )}
    </div>
  );
}
