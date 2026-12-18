"use client";

import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowUp, BellRing, Clock, Lock } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import type { FinderEntry } from "@/components/match/finder/FinderRadar";
import type { CrewFinderView } from "@/hooks/useCrewFinder";
import { cn } from "@/lib/utils";

/** El dedo tiene que moverse esto (px) en vertical antes de arrastrar la hoja: un toque no la mueve. */
const DRAG_THRESHOLD_PX = 8;

interface CrewListSheetProps {
  finder: CrewFinderView;
  /** En el orden de la lista (`sortMembers`). */
  entries: FinderEntry[];
  /** Una línea arriba de la lista (buscando tu ubicación, ubicación negada, nadie comparte). */
  hint: string | null;
  /** Escritorio: va en la página, sin alturas ni arrastre. */
  docked: boolean;
  /** Borde de arriba (px desde arriba de la pantalla) con la hoja baja y alta. */
  lowTop: number;
  highTop: number;
  high: boolean;
  onHighChange: (high: boolean) => void;
  onSelect: (userId: string) => void;
}

/**
 * "Tu crew": hoja fija abajo con dos alturas (baja: el radar se ve entero; alta: tapa el radar, para crews grandes).
 * Fondo sólido, sin blur (scrollea). La manija es un botón y también se arrastra, con umbral y salto a la altura más
 * cercana; solo responde al arrastre vertical, así no pelea con el gesto de volver. La lista también la mueve, como las
 * hojas de iOS (Mathi, 18/12: "se debe poder agarrar la bottom sheet sola"): baja, cualquier arrastre vertical mueve
 * la hoja; alta, arrastrar para abajo con la lista arriba de todo la baja, y si no, la lista scrollea. Mientras se
 * agarra, la barrita se pinta de lima con un brillo, igual que en `BottomSheet`.
 */
export function CrewListSheet({ finder, entries, hint, docked, lowTop, highTop, high, onHighChange, onSelect }: CrewListSheetProps) {
  const offset = Math.max(0, lowTop - highTop);
  const [drag, setDrag] = useState<number | null>(null);
  // Dedo apoyado en la manija o el encabezado: la barrita se pinta de lima, como en las demás hojas (`BottomSheet`).
  const [grabbed, setGrabbed] = useState(false);
  const gesture = useRef<{ x: number; y: number; base: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  // Lo último de cada render, para los listeners nativos de la lista (se registran una sola vez).
  const latest = useRef({ high, offset, onHighChange });
  useLayoutEffect(() => {
    latest.current = { high, offset, onHighChange };
  });

  // Arrastre desde la lista. Con listeners nativos: hace falta `preventDefault` en `touchmove` para que la lista no
  // scrollee mientras se mueve la hoja, y los de React son pasivos. Se decide con el primer movimiento (antes de que
  // iOS arranque el scroll): una vez que la lista scrollea, sigue scrolleando hasta soltar.
  useEffect(() => {
    const el = listRef.current;
    if (!el || docked) return;
    let g: { x: number; y: number; base: number; mode: "idle" | "sheet" | "scroll" } | null = null;
    let last = 0;
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        g = null;
        return;
      }
      const { high: isHigh, offset: off } = latest.current;
      g = { x: e.touches[0].clientX, y: e.touches[0].clientY, base: isHigh ? 0 : off, mode: "idle" };
      last = g.base;
    };
    const move = (e: TouchEvent) => {
      if (!g || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - g.y;
      const dx = e.touches[0].clientX - g.x;
      const { high: isHigh, offset: off } = latest.current;
      if (g.mode === "idle") {
        if (Math.abs(dy) < 2 && Math.abs(dx) < 2) return;
        const vertical = Math.abs(dy) > Math.abs(dx);
        g.mode = vertical && (!isHigh || (dy > 0 && el.scrollTop <= 0)) ? "sheet" : "scroll";
      }
      if (g.mode !== "sheet") return;
      if (e.cancelable) e.preventDefault();
      last = Math.max(0, Math.min(off, g.base + dy));
      setDrag(last);
    };
    const end = () => {
      const moved = g?.mode === "sheet" && Math.abs(last - g.base) > DRAG_THRESHOLD_PX;
      const wasSheet = g?.mode === "sheet";
      g = null;
      if (!wasSheet) return;
      setDrag(null);
      if (moved) latest.current.onHighChange(last < latest.current.offset / 2);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("touchcancel", end, { passive: true });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [docked]);

  // Se suelta en cualquier lado: un toque que se corre fuera de la manija no la deja pintada.
  useEffect(() => {
    if (!grabbed) return;
    const release = () => setGrabbed(false);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [grabbed]);

  // Sin "N de M comparten" (Mathi, 18/12): se ve en la lista misma.
  const header = (
    <div className="px-5 pb-2 pt-0.5">
      <h2 className="m-0 text-[17px] font-bold">Tu crew</h2>
    </div>
  );
  const list = (
    <>
      {hint && <p className="m-0 mx-5 mb-2 text-[13px] leading-snug text-ink-2">{hint}</p>}
      <ul className="m-0 list-none p-0">
        {entries.map((entry) => (
          <MemberRow key={entry.member.userId} finder={finder} entry={entry} onSelect={onSelect} />
        ))}
      </ul>
    </>
  );

  if (docked) {
    return (
      <section aria-label="Tu crew" className="mt-6 overflow-hidden rounded-hero bg-surface pt-4">
        {header}
        {list}
      </section>
    );
  }

  const translate = drag ?? (high ? 0 : offset);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    gesture.current = { x: event.clientX, y: event.clientY, base: high ? 0 : offset, moved: false };
    setGrabbed(true);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    const dy = event.clientY - g.y;
    const dx = event.clientX - g.x;
    if (!g.moved) {
      if (Math.abs(dy) < DRAG_THRESHOLD_PX || Math.abs(dy) < Math.abs(dx)) return;
      g.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setDrag(Math.max(0, Math.min(offset, g.base + dy)));
  };
  const onPointerEnd = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g?.moved) return;
    swallowClick.current = true;
    onHighChange((drag ?? g.base) < offset / 2);
    setDrag(null);
  };

  return (
    <section
      aria-label="Tu crew"
      className={cn(
        "fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-xl flex-col rounded-t-hero bg-surface shadow-[0_-1px_0_rgba(255,255,255,0.08)]",
        drag === null && "transition-transform duration-[340ms] ease-[var(--nav-slide-ease)] motion-reduce:transition-none",
      )}
      style={{ top: highTop, transform: `translateY(${translate}px)` }}
    >
      <div
        className="shrink-0 touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <button
          type="button"
          aria-expanded={high}
          aria-label={high ? "Achicar la lista y ver el radar" : "Ver toda la crew"}
          onClick={() => {
            if (swallowClick.current) {
              swallowClick.current = false;
              return;
            }
            onHighChange(!high);
          }}
          className="relative flex h-6 w-full items-center justify-center before:absolute before:inset-x-0 before:-bottom-5 before:top-0 before:content-[''] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          <span
            aria-hidden="true"
            className={cn(
              "block h-[5px] w-10 rounded-full transition-[background-color,box-shadow,scale] duration-150",
              grabbed || drag !== null ? "scale-105 bg-accent shadow-[0_0_12px_rgba(212,255,0,0.4)]" : "bg-white/[0.22]",
            )}
          />
        </button>
        {header}
      </div>
      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{ paddingBottom: `calc(${high ? 0 : offset}px + var(--root-safe-bottom) + 1rem)` }}
      >
        {list}
      </div>
    </section>
  );
}

function MemberRow({ finder, entry, onSelect }: { finder: CrewFinderView; entry: FinderEntry; onSelect: (userId: string) => void }) {
  const { member, reading, kind, distance, status, name } = entry;
  const tappable = member.sharing || reading.mode !== "none";
  const showArrow = (kind === "live" || kind === "searching") && reading.angle !== null && !!distance && !distance.within;
  const canPing = !member.live || !!member.lockedOnly;
  const quiet = kind === "auto" || kind === "off";
  const content = (
    <>
      <span className="relative size-11 shrink-0">
        {kind === "searching" && (
          <span aria-hidden="true" className="absolute -inset-1 rounded-full border-2 border-accent motion-safe:animate-[finder-ping_1.6s_cubic-bezier(.2,.6,.3,1)_infinite]" />
        )}
        <span aria-hidden="true" className="absolute inset-0 rounded-full" style={{ boxShadow: rowRing(entry) }}>
          <Avatar src={member.avatarUrl ?? undefined} fallback={name.charAt(0).toUpperCase()} className="size-full border-0 bg-[#2A2E35] text-[17px]" />
        </span>
        {kind === "locked" ? (
          <span aria-hidden="true" className="absolute -bottom-[3px] -right-[3px] flex size-[18px] items-center justify-center rounded-full bg-accent">
            <Lock className="size-2.5 text-on-accent" strokeWidth={3} />
          </span>
        ) : kind === "stale" || entry.oldLocation ? (
          <span aria-hidden="true" className="absolute -bottom-[3px] -right-[3px] flex size-[18px] items-center justify-center rounded-full bg-[#3A3F47]">
            <Clock className="size-[11px] text-ink" strokeWidth={2.6} />
          </span>
        ) : null}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span className="truncate text-[16px] font-semibold">{name}</span>
        <span className={cn("text-[13px] leading-[1.3]", kind === "searching" ? "font-medium text-accent" : "text-ink-2")}>{status}</span>
      </span>
      {distance && (
        <span className="flex shrink-0 items-center gap-2.5">
          <span className={cn("num-display text-[22px] tabular-nums", distance.exact ? "text-accent" : "text-ink")}>{distance.text}</span>
          {showArrow && (
            <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full bg-surface-2">
              <ArrowUp
                className="size-4 text-ink transition-transform duration-[400ms] motion-reduce:transition-none"
                strokeWidth={2.6}
                style={{ transform: `rotate(${reading.angle}deg)` }}
              />
            </span>
          )}
        </span>
      )}
    </>
  );
  const rowClass = cn("flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-1 text-left", quiet && "opacity-[0.62]");
  return (
    <li className="flex min-h-[68px] items-center gap-3 border-t border-white/[0.06] px-5">
      {tappable ? (
        <button
          type="button"
          onClick={() => onSelect(member.userId)}
          aria-label={`${name}. ${status}${distance ? `. ${capitalizeFirst(distance.spoken)}` : ""}. Abrir su ficha.`}
          className={cn(rowClass, "rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent")}
        >
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
      {canPing && <PingButton finder={finder} userId={member.userId} short={entry.short} iconOnly={!!distance} />}
    </li>
  );
}

function capitalizeFirst(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function rowRing(entry: FinderEntry): string {
  if (entry.kind === "locked") return "0 0 0 2px rgba(212,255,0,0.55)";
  if (entry.kind === "stale") return "0 0 0 2px rgba(255,255,255,0.28)";
  if (entry.kind === "live" || entry.kind === "searching") {
    return entry.reading.mode === "uwb" ? "0 0 0 2.5px #D4FF00, 0 0 0 6px rgba(212,255,0,0.18)" : "0 0 0 2px #D4FF00";
  }
  return "0 0 0 1px rgba(255,255,255,0.14)";
}

/** "Avisarle": con distancia, solo la campanita (44 px); sin distancia, campanita y texto. */
function PingButton({ finder, userId, short, iconOnly }: { finder: CrewFinderView; userId: string; short: string; iconOnly: boolean }) {
  const [failed, setFailed] = useState(false);
  const sent = finder.pingedRecently(userId);
  const label = failed ? "Reintentar" : sent ? "Avisado" : "Avisarle";
  return (
    <button
      type="button"
      disabled={sent}
      onClick={() => {
        setFailed(false);
        finder.ping(userId).catch(() => setFailed(true));
      }}
      aria-label={sent ? `Ya le avisaste a ${short}` : `Avisarle a ${short} que lo estás buscando`}
      className={cn(
        "flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-control bg-surface-2 text-[14px] font-semibold transition-transform active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default",
        iconOnly ? "px-0" : "px-3.5",
        sent ? "text-ink-3" : "text-ink",
      )}
    >
      <BellRing className="size-4" strokeWidth={2.2} aria-hidden="true" />
      {(!iconOnly || failed) && <span>{label}</span>}
    </button>
  );
}
