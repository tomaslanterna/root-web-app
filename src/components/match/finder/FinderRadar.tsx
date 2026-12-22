"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Clock, Lock } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { useSmoothHeading } from "@/hooks/useSmoothHeading";
import {
  GPS_DIRECTION_FACTOR,
  RADAR_CLUSTER_PX,
  RADAR_ZONE_FRACTION,
  bearingDegrees,
  clusterPoints,
  distanceMeters,
  gpsUncertainty,
  haloDiameter,
  joinNames,
  parkSlot,
  radarRadius,
  smoothBearing,
  type FinderDistanceText,
  type FinderFix,
  type FinderMemberKind,
  type FinderReading,
} from "@/lib/crewFinder";
import { cn } from "@/lib/utils";
import type { CrewFinderMember } from "@/types/crewFinder";

/** Una persona de la crew como la ven el radar y la lista (la arma la página con `readingFor`). */
export interface FinderEntry {
  member: CrewFinderMember;
  name: string;
  /** Primer nombre, para los textos cortos. */
  short: string;
  reading: FinderReading;
  kind: FinderMemberKind;
  distance: FinderDistanceText | null;
  status: string;
  /** Su ubicación tiene más de 1 min (relojito), aunque tenga root abierto. */
  oldLocation: boolean;
}

/** Margen entre el borde del radar y el anillo de 400 m: deja lugar a la foto y su distancia. */
const EDGE_PX = 24;
/** Separación entre fotos cuando se abre un grupo. */
const FAN_STEP_PX = 52;
const MOVE_EASE = "cubic-bezier(.22,.61,.36,1)";
const RINGS = [10, 50, 150, 400];
const RING_LABELS: Record<number, string> = { 10: "10 m", 50: "50 m", 400: "400 m" };
/**
 * Dos anillos corridos 2 s. El segundo espera 2 s de verdad (sin relleno queda invisible): con un retraso negativo, al
 * abrir la pantalla salían dos anillos a la vez.
 */
const WAVE_DELAYS = ["0s", "2s"];
const WAVE_BACKGROUND =
  "radial-gradient(circle, rgba(212,255,0,0) 0%, rgba(212,255,0,0) 52%, rgba(212,255,0,0.04) 62%, rgba(212,255,0,0.14) 68.5%, rgba(212,255,0,0.6) 70.3%, rgba(212,255,0,0) 71%)";

/**
 * El mapa (norte, halos y personas con rumbo) gira entero con la brújula; `--radar-rot` lo anima cuadro a cuadro
 * `useSmoothHeading`. Lo que tiene texto o fotos gira al revés para quedar derecho.
 */
const WORLD_ROTATION: CSSProperties = { transform: "rotate(calc(var(--radar-rot, 0) * -1deg))" };
const UPRIGHT: CSSProperties = { transform: "rotate(calc(var(--radar-rot, 0) * 1deg))" };

interface Placement {
  entry: FinderEntry;
  /** "world": por rumbo (gira con la brújula). "screen": fijo en pantalla (UWB con dirección, o sin ninguna dirección). */
  layer: "world" | "screen";
  x: number;
  y: number;
  halo: number | null;
  /**
   * La dirección es solo aproximada: dónde puede estar, alrededor tuyo. "area": dentro del error del GPS (un círculo
   * de ese radio). "ring": distancia UWB exacta sin dirección (en algún lado de ese anillo).
   */
  around?: { kind: "area" | "ring"; r: number };
}

/** Rumbo aproximado de cada persona sin dirección confiable (`smoothBearing`). */
type RoughBearings = Record<string, { raw: number; shown: number }>;

/** Las personas sin dirección confiable y su rumbo por GPS crudo (el que después se suaviza). */
function roughBearingTargets(entries: FinderEntry[], me: FinderFix | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!me) return out;
  for (const { reading, member, distance } of entries) {
    const loc = member.location;
    if (!loc || reading.distance === null) continue;
    const rough = reading.mode === "uwb" ? reading.angle === null : reading.mode === "gps" && !!distance?.within;
    if (rough) out[member.userId] = bearingDegrees(me, { lat: loc.lat, lng: loc.lng });
  }
  return out;
}

interface FinderRadarProps {
  /** "start": antes de compartir (solo barrido y "Vos"). "crew": la vista de la crew. */
  variant: "start" | "crew";
  me: FinderFix | null;
  heading: number | null;
  /** En el orden de la lista: el primero de un grupo es el que se ve. */
  entries: FinderEntry[];
  now: number;
  onSelect: (userId: string) => void;
  /** La persona con la ficha abierta (se agranda un poco). */
  selectedId?: string | null;
  /** Ubicación negada: el radar queda atrás de la tarjeta. */
  dimmed?: boolean;
  className?: string;
}

function ringShadow(entry: FinderEntry): string {
  if (entry.kind === "locked") return "0 0 0 2px rgba(212,255,0,0.55)";
  if (entry.kind === "stale") return "0 0 0 2px rgba(255,255,255,0.28)";
  if (entry.kind === "live" || entry.kind === "searching") {
    return entry.reading.mode === "uwb" ? "0 0 0 2.5px #D4FF00, 0 0 0 6px rgba(212,255,0,0.18)" : "0 0 0 2px #D4FF00";
  }
  return "0 0 0 1px rgba(255,255,255,0.14)";
}

/**
 * Dónde va cada persona. Con GPS, por rumbo y a su distancia. Dentro del error del GPS el rumbo es solo aproximado: va
 * igual por rumbo (suavizado, `smoothBearing`), así gira con el teléfono como el resto del mapa, y el margen se pinta
 * alrededor tuyo. Antes quedaba "estacionada" en un lugar fijo de pantalla y al girar el teléfono no se movía (Mathi,
 * 22/12: "hace perder muchísima confianza"). Con UWB, la distancia exacta: si hay brújula y dirección UWB, en esa
 * dirección (relativa al teléfono, que con brújula es arriba); si no, por el rumbo del GPS, con un anillo punteado a esa
 * distancia cuando el GPS no alcanza para la dirección. Solo sin ninguna ubicación por GPS queda estacionada.
 */
function placeEntries(
  entries: FinderEntry[],
  me: FinderFix,
  heading: number | null,
  now: number,
  R: number,
  box: number,
  rough: RoughBearings,
): Placement[] {
  const zone = R * RADAR_ZONE_FRACTION;
  const placements: Placement[] = [];
  let parked = 0;
  const park = (entry: FinderEntry, r: number) => {
    const angle = (parkSlot(parked++) * Math.PI) / 180;
    placements.push({ entry, layer: "screen", x: r * Math.sin(angle), y: -r * Math.cos(angle), halo: null });
  };
  for (const entry of entries) {
    const { reading, member } = entry;
    if (reading.distance === null) continue;
    const loc = member.location;
    const friend = loc ? { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, at: Date.parse(loc.at) } : null;
    if (reading.mode === "uwb") {
      const r = radarRadius(reading.distance, R);
      if (heading !== null && reading.angle !== null) {
        const a = (reading.angle * Math.PI) / 180;
        placements.push({ entry, layer: "screen", x: r * Math.sin(a), y: -r * Math.cos(a), halo: null });
      } else if (friend && reading.distance >= gpsUncertainty(me, friend, now) * GPS_DIRECTION_FACTOR) {
        const b = (bearingDegrees(me, friend) * Math.PI) / 180;
        placements.push({ entry, layer: "world", x: r * Math.sin(b), y: -r * Math.cos(b), halo: null });
      } else if (friend && rough[member.userId]) {
        // Distancia exacta, dirección solo por GPS: gira con el teléfono y el anillo dice "a esta distancia, por acá".
        const b = (rough[member.userId].shown * Math.PI) / 180;
        placements.push({ entry, layer: "world", x: r * Math.sin(b), y: -r * Math.cos(b), halo: null, around: { kind: "ring", r } });
      } else {
        park(entry, r);
      }
      continue;
    }
    if (!friend || reading.mode !== "gps") continue;
    if (entry.distance?.within) {
      // Dentro del error del GPS: va por el rumbo aproximado (gira con el teléfono como todo el mapa, antes quedaba
      // quieta en un lugar fijo) y el margen se pinta alrededor tuyo, para que no parezca una dirección exacta.
      const guess = rough[member.userId];
      if (!guess) {
        park(entry, zone * 0.86);
        continue;
      }
      const d = distanceMeters(me, friend);
      const r = Math.min(radarRadius(d, R), zone * 0.86);
      const b = (guess.shown * Math.PI) / 180;
      placements.push({
        entry,
        layer: "world",
        x: r * Math.sin(b),
        y: -r * Math.cos(b),
        halo: null,
        around: reading.uncertainty !== null ? { kind: "area", r: Math.min(R, radarRadius(reading.uncertainty, R)) } : undefined,
      });
      continue;
    }
    const d = distanceMeters(me, friend);
    const r = radarRadius(d, R);
    const b = (bearingDegrees(me, friend) * Math.PI) / 180;
    placements.push({
      entry,
      layer: "world",
      x: r * Math.sin(b),
      y: -r * Math.cos(b),
      halo: reading.uncertainty !== null ? haloDiameter(d, reading.uncertainty, R, box) : null,
    });
  }
  return placements;
}

/**
 * Radar de "Buscar a tu crew" (rediseño de dic 2026): vos en el centro, una zona "cerca" de 10 m alrededor y la crew a su
 * distancia (lineal hasta 10 m, logarítmica hasta 400 m) y rumbo. El error del GPS es un halo alrededor de cada uno;
 * sin halo es distancia exacta (UWB). Con brújula gira con el teléfono (arriba = hacia donde mirás); sin brújula el
 * norte queda arriba. Las fotos encimadas se agrupan con "+N" y se abren al tocarlas. Onda (Mathi, 18/12): cada 2 s sale
 * un anillo desde vos hacia afuera, que tarda 3 s en llegar al borde; el cono de visión (lo que mirás con la brújula)
 * queda fijo y difuminado. Antes era el barrido que giraba de #198.
 */
export function FinderRadar({
  variant,
  me,
  heading,
  entries,
  now,
  onSelect,
  selectedId = null,
  dimmed = false,
  className,
}: FinderRadarProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState(0);
  const [fan, setFan] = useState<string | null>(null);
  const crew = variant === "crew";
  useSmoothHeading(rootRef, crew ? heading : null);

  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setBox(el.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // cacheComponents: al irse de la pantalla, el grupo abierto vuelve a cerrarse.
  useLayoutEffect(() => () => setFan(null), []);

  // Rumbo aproximado de quien no tiene dirección confiable: se suaviza con cada lectura nueva (patrón de React para
  // ajustar estado al renderizar, sin efectos). Así gira con el teléfono sin saltar de un lado al otro con el ruido.
  const [rough, setRough] = useState<RoughBearings>({});
  const targets = crew ? roughBearingTargets(entries, me) : {};
  let nextRough: RoughBearings | null = null;
  for (const [id, raw] of Object.entries(targets)) {
    const step = smoothBearing(rough[id], raw);
    if (step !== rough[id]) nextRough = { ...(nextRough ?? rough), [id]: step };
  }
  if (nextRough) setRough(nextRough);
  const bearings = nextRough ?? rough;

  const S2 = box / 2;
  const R = Math.max(0, S2 - EDGE_PX);
  const zone = R * RADAR_ZONE_FRACTION;
  const placements = crew && me && box > 0 ? placeEntries(entries, me, heading, now, R, box, bearings) : [];
  // Margen del GPS alrededor tuyo (el más grande de quienes están dentro del error) y los anillos de distancia UWB sin
  // dirección: dicen que la dirección es aproximada.
  const areaR = Math.max(0, ...placements.map((p) => (p.around?.kind === "area" ? p.around.r : 0)));
  const ringRs = placements.flatMap((p) => (p.around?.kind === "ring" ? [p.around.r] : []));
  const world = placements.filter((p) => p.layer === "world");
  const screen = placements.filter((p) => p.layer === "screen");
  // Solo se agrupan los que van por rumbo: la distancia entre dos de ellos no cambia al girar.
  const clusters = clusterPoints(
    world.map((p) => ({ id: p.entry.member.userId, x: p.x, y: p.y })),
    RADAR_CLUSTER_PX,
  );
  const byId = new Map(world.map((p) => [p.entry.member.userId, p]));
  const located = placements.length > 0;
  const locating = crew && !me;
  // Dónde queda cada foto en pantalla (los de rumbo giran con la brújula), para no tapar la distancia de los anillos.
  const rot = ((heading ?? 0) * Math.PI) / 180;
  const onScreen = placements.map((p) =>
    p.layer === "world" ? { x: p.x * Math.cos(rot) + p.y * Math.sin(rot), y: -p.x * Math.sin(rot) + p.y * Math.cos(rot) } : { x: p.x, y: p.y },
  );
  const labelFree = (y: number) => !onScreen.some((p) => Math.abs(p.x) < 46 && Math.abs(p.y - y) < 34);

  const dot = (placement: Placement, options: { offset?: number; group?: Placement[]; anchor?: { x: number; y: number } } = {}) => {
    const { entry } = placement;
    const { member } = entry;
    const group = options.group;
    const ids = group ? group.map((p) => p.entry.member.userId) : [member.userId];
    const label = entry.distance;
    const spoken = label?.spoken ?? "";
    const extra =
      entry.kind === "searching" ? ", te está buscando" : entry.kind === "locked" ? ", con el teléfono bloqueado" : entry.oldLocation ? ", ubicación vieja" : "";
    const aria = group
      ? `${joinNames(group.map((p) => p.entry.short), group.length)}, ${spoken}. Tocá para separarlos.`
      : `${entry.name}, ${spoken}${extra}`;
    const key = ids.join(" ");
    const at = options.anchor ?? placement;
    const inner = (
      <button
        type="button"
        data-radar-ids={ids.join(" ")}
        aria-label={aria}
        onClick={(event) => {
          event.stopPropagation();
          if (group) setFan(key);
          else onSelect(member.userId);
        }}
        className="absolute left-0 top-0 size-11 -translate-x-1/2 -translate-y-1/2 rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{
          transform: options.offset ? `translateX(${options.offset}px)` : undefined,
          transition: "transform 220ms ease-out",
          opacity: entry.kind === "stale" ? 0.75 : 1,
        }}
      >
        {entry.kind === "searching" && (
          <span aria-hidden="true" className="absolute -inset-1 rounded-full border-2 border-accent motion-safe:animate-[finder-ping_1.6s_cubic-bezier(.2,.6,.3,1)_infinite]" />
        )}
        <span
          aria-hidden="true"
          className="absolute inset-[2px] rounded-full transition-transform duration-200"
          style={{ boxShadow: ringShadow(entry), transform: selectedId === member.userId ? "scale(1.12)" : undefined }}
        >
          <Avatar src={member.avatarUrl ?? undefined} fallback={entry.name.charAt(0).toUpperCase()} className="size-full border-0 bg-[#2A2E35] text-[15px]" />
        </span>
        {entry.kind === "locked" ? (
          <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-accent">
            <Lock className="size-2.5 text-on-accent" strokeWidth={3} />
          </span>
        ) : entry.kind === "stale" || entry.oldLocation ? (
          <span aria-hidden="true" className="absolute -bottom-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-[#3A3F47]">
            <Clock className="size-[11px] text-ink" strokeWidth={2.6} />
          </span>
        ) : null}
        {group && (
          <span
            aria-hidden="true"
            className="absolute -right-2 -top-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-ink px-[5px] text-[12px] font-extrabold text-bg"
          >
            +{group.length - 1}
          </span>
        )}
        {label && (
          <span
            aria-hidden="true"
            className={cn(
              "absolute left-1/2 top-[46px] -translate-x-1/2 whitespace-nowrap rounded-full bg-bg px-1.5 py-px text-[12px] font-[650] tabular-nums",
              label.exact ? "text-accent" : "text-ink",
            )}
          >
            {label.text}
          </span>
        )}
      </button>
    );
    return (
      <span
        key={key}
        className="absolute left-1/2 top-1/2 size-0 motion-safe:transition-transform motion-safe:duration-700"
        style={{
          transform: `translate(${at.x}px, ${at.y}px)`,
          transitionTimingFunction: MOVE_EASE,
          zIndex: entry.kind === "searching" ? 5 : selectedId === member.userId ? 4 : 3,
        }}
      >
        {placement.layer === "world" ? (
          <span className="absolute left-0 top-0 size-0" style={UPRIGHT}>
            {inner}
          </span>
        ) : (
          inner
        )}
      </span>
    );
  };

  const worldDots = clusters.flatMap((cluster) => {
    const members = cluster.ids.map((id) => byId.get(id)!);
    if (members.length === 1) return [dot(members[0])];
    const key = cluster.ids.join(" ");
    if (fan !== key) return [dot(members[0], { group: members, anchor: cluster })];
    return members.map((p, i) => dot(p, { offset: (i - (members.length - 1) / 2) * FAN_STEP_PX, anchor: cluster }));
  });
  const halos = clusters.flatMap((cluster) => {
    const members = cluster.ids.map((id) => byId.get(id)!);
    const fanned = members.length > 1 && fan === cluster.ids.join(" ");
    const shown = members.length > 1 && !fanned ? [members[0]] : members;
    return shown
      .filter((p) => p.halo !== null)
      .map((p) => (
        <span
          key={p.entry.member.userId}
          aria-hidden="true"
          className="absolute left-1/2 top-1/2 size-0 motion-safe:transition-transform motion-safe:duration-700"
          style={{ transform: `translate(${cluster.x}px, ${cluster.y}px)`, transitionTimingFunction: MOVE_EASE }}
        >
          <span className="absolute left-0 top-0 size-0" style={UPRIGHT}>
            <span
              className="absolute left-0 top-0 rounded-full motion-safe:transition-[width,height] motion-safe:duration-700"
              style={{
                width: p.halo!,
                height: p.halo!,
                transform: `translate(-50%, -50%) translateX(${fanned ? (members.indexOf(p) - (members.length - 1) / 2) * FAN_STEP_PX : 0}px)`,
                background: `radial-gradient(circle, ${p.entry.kind === "live" || p.entry.kind === "searching" ? "rgba(212,255,0,0.24)" : "rgba(242,243,239,0.14)"} 0%, ${p.entry.kind === "live" || p.entry.kind === "searching" ? "rgba(212,255,0,0.24)" : "rgba(242,243,239,0.14)"} 52%, transparent 74%)`,
              }}
            />
          </span>
        </span>
      ));
  });

  return (
    <div
      ref={rootRef}
      className={cn("relative isolate mx-auto aspect-square w-full transition-opacity", className)}
      style={{ opacity: dimmed ? 0.35 : 1 }}
      onClick={() => setFan(null)}
    >
      {/*
        Onda de radar (Mathi, 18/12): un anillo lima que sale del centro hacia afuera, uno nuevo cada 2 s. Cada uno tarda
        3 s en llegar al borde, así que son dos anillos en ciclos de 4 s (3 s de viaje y 1 s quietos), corridos 2 s. Solo
        CSS: no vuelve a renderizar React. Con "reducir movimiento" no hay onda.
      */}
      {WAVE_DELAYS.map((delay) => (
        <span
          key={delay}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full opacity-0 motion-safe:animate-[finder-wave_4s_cubic-bezier(.2,.6,.35,1)_infinite] motion-reduce:hidden"
          style={{ animationDelay: delay, background: WAVE_BACKGROUND }}
        />
      ))}
      {/* Anillos en 10, 50, 150 y 400 m; el de 10 m es la zona "cerca". */}
      {box > 0 &&
        RINGS.map((meters) => {
          const r = meters === 10 ? zone : radarRadius(meters, R);
          return (
            <span
              key={meters}
              aria-hidden="true"
              className="absolute rounded-full"
              style={{
                left: S2 - r,
                top: S2 - r,
                width: 2 * r,
                height: 2 * r,
                boxShadow: `inset 0 0 0 1px ${meters === 10 ? "rgba(255,255,255,0.16)" : "rgba(255,255,255,0.08)"}`,
                background: meters === 10 ? "rgba(255,255,255,0.03)" : undefined,
              }}
            />
          );
        })}
      {areaR > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full motion-safe:transition-all motion-safe:duration-700"
          style={{
            left: S2 - areaR,
            top: S2 - areaR,
            width: 2 * areaR,
            height: 2 * areaR,
            background: "radial-gradient(circle, rgba(242,243,239,0.13) 0%, rgba(242,243,239,0.10) 72%, rgba(242,243,239,0) 100%)",
          }}
        />
      )}
      {ringRs.map((r, i) => (
        <span
          key={`ring-${i}`}
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full border-[1.5px] border-dashed border-accent/45 motion-safe:transition-all motion-safe:duration-700"
          style={{ left: S2 - r, top: S2 - r, width: 2 * r, height: 2 * r }}
        />
      ))}
      {/*
        Haz: hacia dónde mirás (con brújula el radar gira con el teléfono, así que siempre apunta arriba). Fijo y
        difuminado (Mathi, 18/12); sin brújula no se ve.
      */}
      {crew && me && heading !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background: "conic-gradient(from -25deg, rgba(212,255,0,0.30) 0deg, rgba(212,255,0,0.10) 50deg, transparent 50deg)",
            maskImage: "radial-gradient(circle, black 0%, black 28%, transparent 68%)",
            WebkitMaskImage: "radial-gradient(circle, black 0%, black 28%, transparent 68%)",
          }}
        />
      )}
      {/* Distancia de los anillos, sobre el eje de abajo (no gira): solo con alguien ubicado y si no tapa a nadie. */}
      {located &&
        RINGS.filter((meters) => RING_LABELS[meters]).map((meters) => {
          const y = meters === 10 ? zone : radarRadius(meters, R);
          return (
            <span
              key={meters}
              aria-hidden="true"
              className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-[4px] bg-bg px-[3px] text-[11px] font-medium tabular-nums text-ink-3 transition-opacity duration-300"
              style={{ left: S2, top: S2 + y, opacity: labelFree(y) ? 1 : 0 }}
            >
              {RING_LABELS[meters]}
            </span>
          );
        })}
      <div className="pointer-events-none absolute inset-0" style={WORLD_ROTATION}>
        {crew && me && box > 0 && (
          <span aria-hidden="true" className="absolute left-1/2 top-1/2 size-0" style={{ transform: `translateY(${-(S2 - 8)}px)` }}>
            <span className="absolute left-0 top-0 size-0" style={UPRIGHT}>
              <span className="absolute left-0 top-0 flex size-[22px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-bg text-[11px] font-extrabold text-ink shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]">
                N
              </span>
            </span>
          </span>
        )}
        {halos}
      </div>
      {/* Vos */}
      <span
        aria-hidden="true"
        className={cn(
          "absolute left-1/2 top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full",
          locating
            ? "bg-ink-3 shadow-[0_0_0_6px_rgba(255,255,255,0.08)] motion-safe:animate-[finder-breathe_1.4s_ease-in-out_infinite]"
            : "bg-accent shadow-[0_0_0_6px_rgba(212,255,0,0.18)]",
        )}
      />
      {(!crew || locating) && (
        <span aria-hidden="true" className="absolute left-1/2 top-[calc(50%+14px)] -translate-x-1/2 text-[12px] font-semibold text-ink-2">
          Vos
        </span>
      )}
      <div className="pointer-events-none absolute inset-0 [&_button]:pointer-events-auto" style={WORLD_ROTATION}>
        {worldDots}
      </div>
      <div className="pointer-events-none absolute inset-0 [&_button]:pointer-events-auto">{screen.map((p) => dot(p))}</div>
    </div>
  );
}

/** Si hay halos (margen del GPS) o distancias exactas en el radar: para la leyenda de abajo. */
export function radarLegend(entries: FinderEntry[], me: FinderFix | null): { halo: boolean; exact: boolean } {
  if (!me) return { halo: false, exact: false };
  return {
    halo: entries.some((e) => e.reading.mode === "gps" && e.reading.distance !== null && !!e.member.location),
    exact: entries.some((e) => e.reading.mode === "uwb" && e.reading.distance !== null),
  };
}
