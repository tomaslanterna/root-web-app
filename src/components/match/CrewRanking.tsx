"use client";

import "./crew-ranking.css";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { haptic, prefersReducedMotion } from "@/lib/haptics";
import {
  STACK_SPACING_PX,
  cardLayout,
  dragPosition,
  releaseTarget,
  springSettled,
  springStep,
  type CardLayout,
  type SpringState,
} from "@/lib/walletStack";
import Link from "next/link";
import { Lock, UserPlus } from "lucide-react";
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
  flipId,
}: {
  entry: CrewRankingEntry;
  /** Marca para animar la foto a su nuevo puesto al cambiar de evento (useFlip). */
  flipId?: string;
  className: string;
  text?: string;
  style?: CSSProperties;
}) {
  return (
    <span data-flip={flipId} className={cn("relative inline-flex shrink-0 rounded-full", className)} style={style}>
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
  // Próximo: punto lima de 6px + "Sáb 30 ene · Próximo"; finalizado: "Vie 13 nov · 6.355 pasos de la crew".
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

const WHEEL_STEP_PX = 16;
const IDLE_CONFIRM_MS = 600;

function EventCard({ option, layout, highlight }: { option: EventOption; layout: CardLayout; highlight: number }) {
  return (
    <div
      aria-hidden="true"
      className="wallet-card wallet-card--focus absolute inset-x-0 top-0 h-[60px] px-2.5 rounded-[14px] flex items-center gap-3 overflow-hidden will-change-transform"
      style={
        {
          transform: `translate3d(0, ${layout.y}px, 0) scale(${layout.scale})`,
          transformOrigin: "50% 0",
          opacity: layout.opacity,
          zIndex: layout.zIndex,
          "--wallet-focus": highlight.toFixed(3),
        } as CSSProperties
      }
    >
      <span className="flex-1 min-w-0 flex items-center gap-3" style={{ opacity: layout.content }}>
        <EventPoster url={option.imageUrl} />
        <span className="flex-1 min-w-0 flex flex-col">
          <span className="text-[15px] font-semibold text-[#F5F5F7] truncate">{option.title}</span>
          <EventSubtitle option={option} />
        </span>
      </span>
      {layout.dim > 0 && (
        <span className="absolute inset-0 rounded-[14px] bg-[#0A0A0D] pointer-events-none" style={{ opacity: layout.dim * 0.3 }} />
      )}
    </div>
  );
}

type DragState = {
  id: number;
  startY: number;
  startPos: number;
  moved: boolean;
  samples: { t: number; y: number }[];
};

/**
 * "Por evento": los eventos de la crew como una pila de la Wallet de Apple (ordenados por fecha).
 * Cerrada: el evento elegido y dos bordes que asoman. Tocarla o deslizar hacia abajo la abre apenas (128px) por encima
 * del ranking. Con la pila abierta la tarjeta sigue al dedo 1:1 (la posición es continua, ver walletStack.ts) y al
 * soltar va con inercia y un spring al evento más cercano, que queda elegido. La rueda y las flechas pasan de a uno
 * con el mismo spring; tras 600 ms quieta se cierra. Accesible como listbox: flechas, Enter confirma, Escape cancela.
 */
export function WalletEventStack({
  options,
  selectedId,
  onSelect,
}: {
  options: EventOption[];
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(0);
  const [backdropTop, setBackdropTop] = useState(0);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acc = useRef(0);
  const lastWheelStep = useRef(0);
  const drag = useRef<DragState | null>(null);
  // Posición continua (2.4 = entre el evento 2 y el 3), su velocidad en eventos/s y el destino del spring.
  const posRef = useRef(0);
  const velRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const frame = useRef(0);
  const lastIndex = useRef(0);

  const selectedIndex = Math.max(0, options.findIndex((o) => o.id === selectedId));
  const count = options.length;
  const clampIndex = (i: number) => Math.min(count - 1, Math.max(0, i));
  const active = open ? clampIndex(Math.round(pos)) : selectedIndex;

  const clearIdle = () => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = null;
  };
  const stopSpring = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    targetRef.current = null;
  };
  const close = useCallback(() => {
    clearIdle();
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    targetRef.current = null;
    drag.current = null;
    setOpen(false);
    acc.current = 0;
  }, []);
  const confirm = useCallback(
    (index: number) => {
      close();
      const chosen = options[index];
      if (chosen && chosen.id !== selectedId) onSelect(chosen.id);
    },
    [close, options, selectedId, onSelect],
  );
  const armIdle = () => {
    clearIdle();
    idle.current = setTimeout(() => confirm(targetRef.current ?? clampIndex(Math.round(posRef.current))), IDLE_CONFIRM_MS);
  };

  /** Mueve la pila y vibra cada vez que otro evento pasa adelante. */
  const setPosition = (p: number) => {
    posRef.current = p;
    setPos(p);
    const index = clampIndex(Math.round(p));
    if (index !== lastIndex.current) {
      lastIndex.current = index;
      haptic("selection");
    }
  };

  const springTo = (target: number, velocity: number, onDone?: () => void) => {
    cancelAnimationFrame(frame.current);
    targetRef.current = target;
    if (prefersReducedMotion()) {
      velRef.current = 0;
      setPosition(target);
      onDone?.();
      return;
    }
    let state: SpringState = { position: posRef.current, velocity };
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.064, (t - last) / 1000);
      last = t;
      state = springStep(state, target, dt);
      velRef.current = state.velocity;
      if (springSettled(state, target)) {
        frame.current = 0;
        velRef.current = 0;
        setPosition(target);
        onDone?.();
        return;
      }
      setPosition(state.position);
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  };

  const openStack = () => {
    if (count < 2 || open) return;
    const rect = rootRef.current?.getBoundingClientRect();
    setBackdropTop(rect ? rect.top + 76 : 0);
    posRef.current = selectedIndex;
    velRef.current = 0;
    lastIndex.current = selectedIndex;
    setPos(selectedIndex);
    setOpen(true);
  };

  /** Rueda y flechas: de a un evento, con el mismo spring; en las puntas rebota. */
  const step = (d: 1 | -1) => {
    const base = targetRef.current ?? clampIndex(Math.round(posRef.current));
    const next = base + d;
    if (next < 0 || next >= count) {
      springTo(base, d * 5);
      return;
    }
    springTo(next, velRef.current);
  };

  // La rueda necesita un listener no pasivo para no mover la página mientras la pila está abierta.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !open) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      // Un evento por tramo: la rueda de un mouse manda ~100px por clic y un trackpad muchos pasos chicos con
      // inercia, así que se pasa de a uno y se ignora la inercia durante un instante.
      const t = performance.now();
      acc.current += e.deltaY;
      if (t - lastWheelStep.current > 140 && Math.abs(acc.current) >= WHEEL_STEP_PX) {
        step(acc.current > 0 ? 1 : -1);
        acc.current = 0;
        lastWheelStep.current = t;
      }
      armIdle();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  useEffect(
    () => () => {
      clearIdle();
      cancelAnimationFrame(frame.current);
    },
    [],
  );

  if (count === 0) {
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

  const front = options[selectedIndex];
  const behind = Math.min(2, count - 1);
  // Con la pila abierta se dibujan solo las tarjetas cerca de la posición (la que se va, la de adelante y dos atrás).
  const visible: number[] = [];
  if (open) {
    for (let i = Math.floor(pos) - 1; i <= Math.ceil(pos) + 2; i++) if (i >= 0 && i < count) visible.push(i);
  }

  return (
    <div className="relative h-[76px]">
      {open && (
        <div
          aria-hidden="true"
          onClick={close}
          className="fixed inset-x-0 bottom-0 z-30 bg-[rgba(10,10,13,0.45)] backdrop-blur-[3px] wallet-fade-in"
          style={{ top: backdropTop }}
        />
      )}
      <div
        ref={rootRef}
        role="listbox"
        tabIndex={0}
        aria-label="Evento del ranking"
        aria-roledescription="selector de eventos"
        aria-expanded={open}
        aria-activedescendant={`${baseId}-opt-${active}`}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) openStack();
            else {
              step(e.key === "ArrowDown" ? 1 : -1);
              armIdle();
            }
          } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (open) confirm(targetRef.current ?? active);
            else openStack();
          } else if (e.key === "Escape" && open) {
            close();
          }
        }}
        // El arrastre de la pila no es el pull to refresh de la pantalla (que la recargaría entera).
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          // Tocar la pila mientras se acomoda la agarra donde está, como en iOS.
          if (open) {
            stopSpring();
            clearIdle();
          }
          drag.current = {
            id: e.pointerId,
            startY: e.clientY,
            startPos: posRef.current,
            moved: false,
            samples: [{ t: e.timeStamp, y: e.clientY }],
          };
        }}
        onPointerMove={(e) => {
          const p = drag.current;
          if (!p || p.id !== e.pointerId) return;
          if (!open) {
            if (e.clientY - p.startY > 8) {
              e.currentTarget.setPointerCapture(e.pointerId);
              openStack();
              p.moved = true;
              p.startY = e.clientY;
              p.startPos = selectedIndex;
              p.samples = [{ t: e.timeStamp, y: e.clientY }];
            }
            return;
          }
          if (!p.moved && Math.abs(e.clientY - p.startY) > 4) {
            p.moved = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (!p.moved) return;
          // Dedo hacia arriba = el evento siguiente sube adelante, al mismo ritmo que el dedo.
          const raw = p.startPos + (p.startY - e.clientY) / STACK_SPACING_PX;
          setPosition(dragPosition(raw, count));
          p.samples.push({ t: e.timeStamp, y: e.clientY });
          while (p.samples.length > 2 && e.timeStamp - p.samples[0].t > 100) p.samples.shift();
        }}
        onPointerUp={(e) => {
          const p = drag.current;
          drag.current = null;
          if (!p) return;
          if (!open) {
            if (!p.moved) openStack();
            return;
          }
          if (!p.moved) {
            // Tocar con la pila abierta confirma el de adelante.
            confirm(clampIndex(Math.round(posRef.current)));
            return;
          }
          // Velocidad de los últimos ~100 ms, en eventos por segundo.
          const first = p.samples[0];
          const dt = (e.timeStamp - first.t) / 1000;
          const velocity = dt > 0.008 ? (first.y - e.clientY) / STACK_SPACING_PX / dt : 0;
          const target = releaseTarget(posRef.current, velocity, count);
          springTo(target, velocity, () => confirm(target));
        }}
        onPointerCancel={() => {
          drag.current = null;
          if (open) {
            springTo(clampIndex(Math.round(posRef.current)), 0);
            armIdle();
          }
        }}
        className={cn(
          "absolute inset-x-0 top-0 touch-none select-none rounded-[14px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "transition-[height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          open ? "z-40 h-[128px]" : "h-[76px]",
          count > 1 && "cursor-pointer",
        )}
      >
        {/* Lo que leen los lectores de pantalla: la lista entera de eventos. */}
        <ul className="sr-only" role="presentation">
          {options.map((o, i) => (
            <li
              key={o.id}
              id={`${baseId}-opt-${i}`}
              role="option"
              aria-selected={i === selectedIndex}
              onClick={() => confirm(i)}
            >
              {o.title}, {o.dateLabel}, {o.upcoming ? "próximo" : o.stepsLabel || "finalizado"}
            </li>
          ))}
        </ul>

        {open ? (
          visible.map((i) => {
            const d = i - pos;
            return (
              <EventCard
                key={options[i].id}
                option={options[i]}
                layout={cardLayout(d)}
                highlight={Math.max(0, 1 - Math.abs(d) * 2)}
              />
            );
          })
        ) : (
          <>
            {Array.from({ length: behind }, (_, i) => behind - i).map((depth) => (
              <span
                key={`peek-${depth}`}
                aria-hidden="true"
                className="wallet-card wallet-card--peek absolute inset-x-0 top-0 h-[60px] rounded-[14px]"
                style={{ transform: `translateY(${depth * 8}px) scale(${1 - depth * 0.03})`, transformOrigin: "50% 100%", opacity: depth === 1 ? 1 : 0.8 }}
              />
            ))}
            <div
              key={front.id}
              aria-hidden="true"
              className="wallet-card absolute inset-x-0 top-0 h-[60px] px-2.5 rounded-[14px] flex items-center gap-3"
            >
              <EventPoster url={front.imageUrl} />
              <span className="flex-1 min-w-0 flex flex-col">
                <span className="text-[15px] font-semibold text-[#F5F5F7] truncate">{front.title}</span>
                <EventSubtitle option={front} />
              </span>
            </div>
          </>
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

/** Pasos que cuentan hasta el valor nuevo en ~400 ms al cambiar de evento (sin animación con reduced motion). */
function CountUpSteps({ value, className }: { value: number; className?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    from.current = value;
    if (start === value || prefersReducedMotion()) {
      setShown(value);
      return;
    }
    let frame = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 400);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(start + (value - start) * eased));
      if (k < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className={className}>{stepsText(shown)}</span>;
}

/** "▲2" en lima si subió, "▼1" en gris si bajó, respecto al evento anterior. */
function MovementTag({ delta, toFirst }: { delta?: number; toFirst?: boolean }) {
  if (!delta) return null;
  const up = delta > 0;
  return (
    <span
      className={cn("font-mono text-[10px] leading-none tracking-[0.02em] tabular-nums shrink-0", up ? "text-accent" : MUTED)}
      aria-label={up ? `subió ${delta} ${delta === 1 ? "puesto" : "puestos"}` : `bajó ${-delta} ${delta === -1 ? "puesto" : "puestos"}`}
    >
      {toFirst && up ? "▲ SUBIÓ AL 1º" : `${up ? "▲" : "▼"}${Math.abs(delta)}`}
    </span>
  );
}

const PODIUM = {
  1: { avatar: "size-20", step: "h-[72px] bg-[linear-gradient(180deg,rgba(212,255,0,0.22),rgba(212,255,0,0))]", num: "text-accent", steps: "text-accent" },
  2: { avatar: "size-16", step: "h-[52px] bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0))]", num: MUTED, steps: MUTED },
  3: { avatar: "size-16", step: "h-10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0))]", num: MUTED, steps: MUTED },
} as const;

/** Podio 2 · 1 · 3 alineado abajo, con escalones que se desvanecen (sin bloques sólidos). */
export function CrewPodium({
  top,
  label,
  movements = {},
}: {
  top: CrewRankingEntry[];
  label: string;
  movements?: Record<string, number>;
}) {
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
                flipId={entry.userId}
                className={style.avatar}
                text={place === 1 ? "text-[24px]" : "text-[20px]"}
                style={place === 1 ? { boxShadow: "0 0 0 2px var(--color-bg), 0 0 0 4px var(--color-accent)" } : undefined}
              />
              <span className="mt-2.5 max-w-full text-[14px] font-semibold text-[#F5F5F7] truncate">{rankingName(entry)}</span>
              <CountUpSteps value={entry.steps} className={cn("mt-0.5 text-[15px] font-semibold tabular-nums", style.steps)} />
              <span className="mt-1 h-[10px] flex items-center">
                <MovementTag delta={movements[entry.userId]} toFirst={place === 1} />
              </span>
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
  movements = {},
}: {
  entries: CrewRankingEntry[];
  start: number;
  meId?: string;
  label: string;
  movements?: Record<string, number>;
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
              <PersonAvatar entry={entry} flipId={entry.userId} className="size-8" />
              {/* El separador arranca después de la foto, como en iOS. */}
              <span className={cn("flex-1 min-w-0 h-full pr-4 flex items-center gap-2", !last && HAIRLINE)}>
                <span className="min-w-0 text-[16px] text-[#F5F5F7] truncate">{rankingName(entry)}</span>
                {isMe && (
                  <span className="shrink-0 h-[18px] px-1.5 rounded-[4px] bg-accent text-[#0A0A0D] font-mono text-[10px] font-semibold flex items-center">
                    VOS
                  </span>
                )}
                <span className="ml-auto flex items-center gap-2">
                  <MovementTag delta={movements[entry.userId]} />
                  <CountUpSteps
                    value={entry.steps}
                    className={cn("shrink-0 text-[16px] font-semibold tabular-nums", entry.steps > 0 ? "text-[#F5F5F7]" : MUTED)}
                  />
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

/**
 * FLIP: cuando cambia `key` (el evento), cada foto marcada con data-flip se anima desde donde estaba (en el podio o en
 * la lista) hasta su lugar nuevo. Las posiciones se miden relativas al contenedor, así el scroll no cuenta.
 */
export function useFlip(containerRef: React.RefObject<HTMLElement | null>, key: string) {
  const last = useRef<{ key: string; rects: Map<string, { x: number; y: number; w: number }> }>({ key: "", rects: new Map() });
  useLayoutEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const base = root.getBoundingClientRect();
    const rects = new Map<string, { x: number; y: number; w: number }>();
    root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
      const r = el.getBoundingClientRect();
      rects.set(el.dataset.flip!, { x: r.left - base.left, y: r.top - base.top, w: r.width });
    });
    const prev = last.current;
    if (prev.key && prev.key !== key && !prefersReducedMotion()) {
      root.querySelectorAll<HTMLElement>("[data-flip]").forEach((el) => {
        const before = prev.rects.get(el.dataset.flip!);
        const now = rects.get(el.dataset.flip!);
        if (!before || !now) return;
        const dx = before.x - now.x;
        const dy = before.y - now.y;
        const scale = before.w / now.w;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(scale - 1) < 0.01) return;
        el.animate(
          [
            { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, transformOrigin: "top left" },
            { transform: "none", transformOrigin: "top left" },
          ],
          { duration: 420, easing: "cubic-bezier(0.32, 0.72, 0, 1)" },
        );
      });
    }
    last.current = { key, rects };
  });
}
