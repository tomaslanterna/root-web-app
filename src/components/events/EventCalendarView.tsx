"use client";

import "./home/home.css";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import type { Event } from "@/types/events";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { dayHeading } from "@/lib/eventDays";
import { EventAgendaRow, Poster, type OpenEventMenu } from "./home/EventHomeCards";
import { DayHeader } from "./home/ViewSwitch";

interface EventCalendarViewProps {
  events: Event[];
  onToggleGoing: (event: Event) => void;
  onOpenMenu: OpenEventMenu;
  /** Evento abierto en el menú de mantener apretado: su fila se esconde detrás de la vista previa. */
  openMenuId?: string;
  /** Selector de vista, a la derecha del primer mes. */
  viewSwitch: ReactNode;
  /** Alto de lo que queda fijo arriba (header + filtros), para no dejar el día elegido tapado. */
  stickyHeight: () => number;
}

const WEEKDAYS = ["LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB", "DOM"];

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseEventDate(dateString: string): Date | null {
  const d = parseEventRealDate(dateString);
  return Number.isNaN(d.getTime()) ? null : d;
}

const countLabel = (count: number) => `${count} ${count === 1 ? "evento" : "eventos"}`;

interface MonthData {
  year: number;
  month: number; // 0-11
  key: string; // YYYY-MM
  label: string;
  yearLabel: string;
  daysInMonth: number;
  firstDayOffset: number; // 0 for Monday, ..., 6 for Sunday
}

/**
 * Vista Mes: los meses uno debajo del otro con afiches chicos, y los eventos del día elegido (hoy por defecto) debajo de
 * su mes, con las mismas filas de la vista Agenda.
 */
export function EventCalendarView({ events, onToggleGoing, onOpenMenu, openMenuId, viewSwitch, stickyHeight }: EventCalendarViewProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => formatDayKey(today), [today]);

  // Agrupar eventos por día ("YYYY-MM-DD")
  const eventsByDay = useMemo(() => {
    const map = new Map<string, Event[]>();
    for (const event of events) {
      const d = parseEventDate(event.date);
      if (!d) continue;
      const key = formatDayKey(d);
      const list = map.get(key) || [];
      list.push(event);
      map.set(key, list);
    }
    return map;
  }, [events]);

  // Construir lista de meses ordenados cronológicamente hacia abajo (scroll vertical continuo)
  const monthsList = useMemo<MonthData[]>(() => {
    const monthsMap = new Map<string, MonthData>();

    const addMonth = (year: number, month: number) => {
      const key = `${year}-${String(month + 1).padStart(2, "0")}`;
      if (monthsMap.has(key)) return;

      const firstDay = new Date(year, month, 1);
      const dayOfWeek = firstDay.getDay();
      const firstDayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

      const lastDay = new Date(year, month + 1, 0);
      const daysInMonth = lastDay.getDate();

      monthsMap.set(key, {
        year,
        month,
        key,
        label: new Intl.DateTimeFormat("es-AR", { month: "long" }).format(firstDay),
        yearLabel: String(year),
        daysInMonth,
        firstDayOffset,
      });
    };

    // Añadir mes actual y próximos 5 meses
    for (let i = 0; i < 6; i++) {
      const target = new Date(today.getFullYear(), today.getMonth() + i, 1);
      addMonth(target.getFullYear(), target.getMonth());
    }

    // Añadir cualquier mes futuro que contenga eventos
    for (const event of events) {
      const d = parseEventDate(event.date);
      if (d) {
        addMonth(d.getFullYear(), d.getMonth());
      }
    }

    return Array.from(monthsMap.values()).sort((a, b) => a.key.localeCompare(b.key));
  }, [events, today]);

  const [selectedDayKey, setSelectedDayKey] = useState(todayKey);
  const selectedEvents = eventsByDay.get(selectedDayKey) ?? [];
  const heading = useMemo(() => {
    const [y, m, d] = selectedDayKey.split("-").map(Number);
    return dayHeading(new Date(y, m - 1, d), today);
  }, [selectedDayKey, today]);

  const headingRef = useRef<HTMLDivElement>(null);
  // Día recién tocado y dónde estaba en la pantalla.
  const tapped = useRef<{ button: HTMLElement; top: number } | null>(null);

  const selectDay = (dayKey: string, button: HTMLElement) => {
    if (dayKey === selectedDayKey) return;
    tapped.current = { button, top: button.getBoundingClientRect().top };
    setSelectedDayKey(dayKey);
  };

  // Al elegir un día de otro mes, la lista que estaba más arriba se va: se corrige el scroll para que el día tocado quede
  // bajo el dedo (Safari no lo hace solo).
  useLayoutEffect(() => {
    if (!tapped.current) return;
    const { button, top } = tapped.current;
    const moved = button.getBoundingClientRect().top - top;
    if (Math.abs(moved) > 1) window.scrollBy({ top: moved, behavior: "instant" });
  }, [selectedDayKey]);

  // Si el encabezado del día quedó fuera de la pantalla, scroll suave hasta que se vea con su primera fila.
  useEffect(() => {
    const target = headingRef.current;
    if (!tapped.current || !target) return;
    tapped.current = null;
    target.style.scrollMarginTop = `${stickyHeight() + 12}px`;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [selectedDayKey, stickyHeight]);

  return (
    <div className="flex flex-col gap-[26px] [overflow-anchor:none] md:w-full md:max-w-[560px] md:mx-auto">
      {monthsList.map((month, monthIndex) => (
        <section key={month.key} aria-labelledby={`month-${month.key}`} className="flex flex-col">
          <div className="flex items-center justify-between gap-3 min-h-[30px]">
            <DayHeader id={`month-${month.key}`} label={month.label} detail={month.yearLabel} />
            {monthIndex === 0 && viewSwitch}
          </div>

          <div className="month-grid -mx-2 mt-3.5" aria-hidden="true">
            {WEEKDAYS.map((day, index) => (
              <span
                key={day}
                className={cn(
                  "text-center font-display text-[9px] leading-none tracking-[0.04em]",
                  index === 4 || index === 5 ? "text-[rgba(245,245,247,0.55)]" : "text-[rgba(142,142,147,0.7)]",
                )}
              >
                {day}
              </span>
            ))}
          </div>

          <div className="month-grid month-grid--days -mx-2 mt-[9px]">
            {Array.from({ length: month.daysInMonth }).map((_, index) => {
              const dayNum = index + 1;
              const dayKey = `${month.key}-${String(dayNum).padStart(2, "0")}`;
              const dayEvents = eventsByDay.get(dayKey) ?? [];
              const [first, second] = dayEvents;
              return (
                <button
                  type="button"
                  key={dayKey}
                  onClick={(e) => selectDay(dayKey, e.currentTarget)}
                  aria-pressed={dayKey === selectedDayKey}
                  aria-current={dayKey === todayKey ? "date" : undefined}
                  aria-label={`${dayNum} de ${month.label}, ${first ? countLabel(dayEvents.length) : "sin eventos"}`}
                  data-today={dayKey === todayKey || undefined}
                  data-past={dayKey < todayKey || undefined}
                  className="month-day"
                  // El primer día cae en su columna; los demás siguen solos.
                  style={index === 0 ? { gridColumnStart: month.firstDayOffset + 1 } : undefined}
                >
                  {first ? (
                    <>
                      {second && (
                        <span className="month-day__behind">
                          <Poster event={second} sizes="48px" className="size-full brightness-[0.35]" />
                        </span>
                      )}
                      <span className="month-day__poster">
                        <Poster event={first} sizes="(min-width: 768px) 64px, 48px" className="month-day__image size-full" />
                        <span className="month-day__shade" />
                        <span className="month-day__number">{dayNum}</span>
                        {second && <span className="month-day__more home-glass-dark">+{dayEvents.length - 1}</span>}
                      </span>
                    </>
                  ) : (
                    <span className="month-day__circle">{dayNum}</span>
                  )}
                </button>
              );
            })}
          </div>

          {selectedDayKey.startsWith(month.key) && (
            <div key={selectedDayKey} className="month-day-events mt-4">
              {/* Margen de abajo: la barra de navegación y la primera fila. */}
              <div
                ref={headingRef}
                className="flex items-center min-h-[30px] scroll-mb-[calc(var(--root-mobile-nav-clearance)+96px)]"
              >
                <DayHeader
                  id={`day-${selectedDayKey}`}
                  label={heading.label}
                  detail={selectedEvents.length > 0 ? `${heading.detail} · ${countLabel(selectedEvents.length)}` : heading.detail}
                />
              </div>
              {selectedEvents.length > 0 ? (
                <div className="mt-1.5 flex flex-col gap-2">
                  {selectedEvents.map((event) => (
                    <EventAgendaRow
                      key={event.id}
                      event={event}
                      onToggleGoing={onToggleGoing}
                      onOpenMenu={onOpenMenu}
                      hidden={openMenuId === event.id}
                    />
                  ))}
                </div>
              ) : (
                <p className="m-0 mt-1.5 text-[13px] text-[#8E8E93]">No hay fiestas este día</p>
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
