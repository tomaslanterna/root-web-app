"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronDown, ChevronLeft, MapPinOff } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { ErrorState } from "@/components/ui/ErrorState";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { CIRCLE_BUTTON } from "@/components/match/CrewRanking";
import { FinderRadar, radarLegend, type FinderEntry } from "@/components/match/finder/FinderRadar";
import { FinderSteps, type FinderStep } from "@/components/match/finder/FinderSteps";
import { AutoShareSwitch } from "@/components/match/finder/AutoShareSwitch";
import { CrewListSheet } from "@/components/match/finder/CrewListSheet";
import { FinderPermissionsSheet } from "@/components/match/finder/FinderPermissionsSheet";
import { FinderShareSheet } from "@/components/match/finder/FinderShareSheet";
import { LocateReveal, type RevealOrigin } from "@/components/match/finder/LocateReveal";
import { LocateView } from "@/components/match/finder/LocateView";
import { PersonSheet } from "@/components/match/finder/PersonSheet";
import { useFinderPermissions, type FinderPermissionsView } from "@/hooks/useFinderPermissions";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { FINDER_POLL_MS, hasFinderConsent, useCrewFinder, type CrewFinderView } from "@/hooks/useCrewFinder";
import {
  STALE_LOCATION_MS,
  distanceText,
  finderMemberKind,
  isSearchingYou,
  joinNames,
  locationAgeMs,
  memberStatusText,
  sortMembers,
} from "@/lib/crewFinder";
import { cn } from "@/lib/utils";
import type { CrewFinderMember } from "@/types/crewFinder";

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/** Amigo seleccionado en la URL (`?u=<userId>`), para que el aviso "te está buscando" abra Localizar directo. */
function useTargetParam(): [string | null, (userId: string | null) => void] {
  // La primera pantalla es "Cargando…" en el servidor y en el teléfono, así que leer la URL acá no descalza el HTML.
  const [target, setTarget] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const value = new URLSearchParams(window.location.search).get("u");
    return value && UUID.test(value) ? value.toLowerCase() : null;
  });
  const update = useCallback((userId: string | null) => {
    setTarget(userId);
    const url = new URL(window.location.href);
    if (userId) url.searchParams.set("u", userId);
    else url.searchParams.delete("u");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);
  return [target, update];
}

function displayName(member: CrewFinderMember) {
  return member.name?.trim() || member.username || "Alguien";
}

/**
 * Desde "Encontrar a mi crew" de la home llega con `?start=1`: si en este teléfono ya se aceptó compartir, arranca sola
 * (pide ubicación y brújula si faltan). Si nunca se aceptó, queda la pantalla que lo explica, con un solo botón.
 */
function useAutoStart(finder: CrewFinderView) {
  const done = useRef(false);
  const ready = !finder.loading && !!finder.state;
  const { active, start } = finder;
  useEffect(() => {
    if (done.current || !ready) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("start") !== "1") return;
    done.current = true;
    url.searchParams.delete("start");
    window.history.replaceState(null, "", url.pathname + url.search);
    if (!active && hasFinderConsent()) void start();
  }, [ready, active, start]);
}

/** Escritorio: la lista va en la página; en el celular es una hoja fija abajo. */
function useDesktop(): boolean {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setDesktop(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return desktop;
}

/** Con la hoja baja se ven al menos el encabezado y dos filas. */
const MIN_LOW_SHEET_PX = 176;

/**
 * Dónde va el borde de arriba de la hoja "Tu crew": alta, debajo de la fila de estado; baja, debajo del radar y su
 * leyenda (lo que mide el bloque de arriba, que cambia con el aviso "te está buscando" o con texto grande).
 */
function useSheetGeometry(statusRef: RefObject<HTMLElement | null>, topRef: RefObject<HTMLElement | null>, enabled: boolean) {
  const [geometry, setGeometry] = useState({ lowTop: 560, highTop: 160, viewport: 844 });
  useLayoutEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const status = statusRef.current?.getBoundingClientRect();
      const top = topRef.current?.getBoundingClientRect();
      if (!status || !top) return;
      const viewport = window.innerHeight;
      const scroll = window.scrollY;
      const highTop = Math.round(status.bottom + scroll + 8);
      const wanted = Math.round(top.bottom + scroll + 12);
      const lowTop = Math.max(highTop + 120, Math.min(wanted, viewport - MIN_LOW_SHEET_PX));
      setGeometry((prev) =>
        prev.lowTop === lowTop && prev.highTop === highTop && prev.viewport === viewport ? prev : { lowTop, highTop, viewport },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (statusRef.current) observer.observe(statusRef.current);
    if (topRef.current) observer.observe(topRef.current);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [enabled, statusRef, topRef]);
  return geometry;
}

/** El punto de esa persona en el radar visible (las pantallas guardadas por cacheComponents siguen en el DOM). */
function radarOrigin(userId: string): RevealOrigin | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-radar-ids~="${userId}"]`);
  for (const node of nodes) {
    if (typeof node.checkVisibility === "function" && !node.checkVisibility()) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width === 0) continue;
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return null;
}

export default function CrewFinderPage() {
  const { id } = useParams<{ id: string }>();
  const crewId = String(id);
  const goBack = useBackNavigation(`/crews/${crewId}`);
  const [targetId, setTargetId] = useTargetParam();
  const finder = useCrewFinder(crewId, targetId);
  const members = useMemo(() => finder.state?.members ?? [], [finder.state]);
  const target = targetId ? members.find((m) => m.userId === targetId) ?? null : null;
  const uwbSupported = !!finder.capabilities?.supported;
  const { readingFor, now } = finder;

  const entries = useMemo(() => {
    const list: FinderEntry[] = members.map((member) => {
      const reading = readingFor(member);
      const kind = finderMemberKind(member, isSearchingYou(member, uwbSupported));
      const age = locationAgeMs(member, now);
      const name = displayName(member);
      return {
        member,
        name,
        short: name.split(/\s+/)[0] || name,
        reading,
        kind,
        distance: distanceText(reading),
        status: memberStatusText(member, reading, kind, now),
        oldLocation: kind !== "stale" && reading.mode === "gps" && age !== null && age > STALE_LOCATION_MS,
      };
    });
    return sortMembers(list, (e) => ({ kind: e.kind, distance: e.reading.distance, name: e.name }));
  }, [members, readingFor, uwbSupported, now]);

  // La ficha de la persona: queda la última mientras la hoja se cierra.
  const [sheet, setSheet] = useState<{ userId: string; open: boolean } | null>(null);
  const sheetEntry = sheet ? entries.find((e) => e.member.userId === sheet.userId) ?? null : null;
  const [shareOpen, setShareOpen] = useState(false);
  const [listHigh, setListHigh] = useState(false);
  const openSheet = useCallback((userId: string) => setSheet({ userId, open: true }), []);
  const closeSheet = useCallback(() => setSheet((prev) => (prev ? { ...prev, open: false } : null)), []);

  // Localizar: la búsqueda arranca en el mismo toque (`setTargetId`); la transición es solo visual (LocateReveal).
  const [reveal, setReveal] = useState<{ origin: RevealOrigin | null; closing: boolean }>({ origin: null, closing: false });
  const locate = useCallback(
    (userId: string) => {
      setReveal({ origin: radarOrigin(userId) ?? { x: window.innerWidth / 2, y: window.innerHeight * 0.4 }, closing: false });
      setSheet((prev) => (prev ? { ...prev, open: false } : null));
      setTargetId(userId);
    },
    [setTargetId],
  );
  const closeLocate = useCallback(() => setReveal((prev) => ({ ...prev, closing: true })), []);
  const onLocateClosed = useCallback(() => {
    setTargetId(null);
    setReveal({ origin: null, closing: false });
  }, [setTargetId]);

  // cacheComponents: al irse de la pantalla se cierran la ficha y la hoja de compartir, y la lista vuelve a la altura
  // baja (si no, al volver aparecerían abiertas).
  useLayoutEffect(
    () => () => {
      setSheet(null);
      setShareOpen(false);
      setListHigh(false);
    },
    [],
  );

  useAutoStart(finder);
  const permissions = useFinderPermissions(finder);

  if (finder.loading) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-bg text-ink-2" role="status">
        Cargando tu crew…
      </div>
    );
  }
  if (!finder.state) {
    return (
      <ErrorState
        kind={finder.error ? "network" : "not_found"}
        notFoundTitle="No encontramos esta crew"
        onRetry={() => window.location.reload()}
        onBack={goBack}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-bg text-ink md:pb-16">
      <div className="mx-auto w-full max-w-xl px-5">
        <header className="sticky top-0 z-30 -mx-5 flex items-center gap-3 bg-bg px-5 pb-2 pt-[calc(0.75rem+var(--root-safe-top))] md:pt-6">
          <SwipeBack onBack={target ? closeLocate : goBack} />
          <button
            type="button"
            onClick={target ? closeLocate : goBack}
            aria-label={target ? "Cerrar la búsqueda" : "Volver a la crew"}
            className={CIRCLE_BUTTON}
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="m-0 min-w-0 flex-1 truncate font-display text-[20px]">Buscar a tu crew</h1>
        </header>

        {!finder.active ? (
          <StartView finder={finder} entries={entries} />
        ) : (
          <CrewView
            finder={finder}
            entries={entries}
            crewId={crewId}
            permissions={permissions}
            selectedId={sheet?.open ? sheet.userId : null}
            onSelect={openSheet}
            onOpenShare={() => setShareOpen(true)}
            listHigh={listHigh}
            onListHigh={setListHigh}
          />
        )}

        {/* "Localizar": pantalla completa al estilo de Encontrar (la O de puntos, la flecha, "adelante", "Acá"). */}
        {finder.active && target && (
          <LocateReveal key={target.userId} origin={reveal.origin} closing={reveal.closing} onClosed={onLocateClosed}>
            <LocateView finder={finder} member={target} crewId={crewId} name={displayName(target)} onClose={closeLocate} />
          </LocateReveal>
        )}

        {finder.active && (
          <PersonSheet open={!!sheet?.open} finder={finder} entry={sheetEntry} crewId={crewId} onClose={closeSheet} onLocate={locate} />
        )}

        {finder.active && <FinderShareSheet open={shareOpen} onClose={() => setShareOpen(false)} finder={finder} />}

        {/* Todo lo que falta (ubicación, cámara en iPhone 14+, notificaciones, dispositivos cercanos), junto. */}
        {finder.active && <FinderPermissionsSheet permissions={permissions} />}
      </div>
    </div>
  );
}

const FINDER_STEPS: FinderStep[] = [
  {
    title: "Compartí tu ubicación",
    body: "La ve solo tu crew, y solo quien también comparte. Mientras esta pantalla esté abierta y hasta 30 min después.",
  },
  { title: "Acercate con el radar", body: "De lejos, el GPS te dice hacia dónde y a cuántos metros." },
  { title: "Localizalo de cerca", body: "Con iPhone 11 o posterior, una flecha te lleva hasta la persona." },
];

/** Antes de compartir: el radar con "Vos", quiénes ya comparten, los tres pasos y el botón. */
function StartView({ finder, entries }: { finder: CrewFinderView; entries: FinderEntry[] }) {
  const sharing = entries.filter((e) => e.member.sharing);
  return (
    <section className="mt-2 flex flex-col">
      <FinderRadar
        variant="start"
        me={null}
        heading={null}
        entries={[]}
        now={finder.now}
        onSelect={() => undefined}
        className="max-w-[min(280px,34dvh)]"
      />
      <div className="mt-6 flex items-center justify-center gap-2.5" aria-live="polite">
        {sharing.length > 0 && (
          <span aria-hidden="true" className="flex">
            {sharing.slice(0, 3).map((e, i) => (
              <Avatar
                key={e.member.userId}
                src={e.member.avatarUrl ?? undefined}
                fallback={e.name.charAt(0).toUpperCase()}
                size="sm"
                className={cn("size-7 border-0 bg-[#2A2E35] text-[12px] shadow-[0_0_0_2px_#0A0B0D]", i > 0 && "-ml-2")}
              />
            ))}
          </span>
        )}
        <p className={cn("m-0 text-[14px] leading-snug text-ink-2", sharing.length === 0 && "text-center")}>
          {sharing.length === 0
            ? "Nadie de la crew está compartiendo todavía."
            : `${joinNames(sharing.map((e) => e.short))} ${sharing.length === 1 ? "ya está compartiendo" : "ya están compartiendo"}`}
        </p>
      </div>
      <FinderSteps steps={FINDER_STEPS} className="mt-6" />
      {/* Abajo fijo, con fondo sólido: en teléfonos chicos los pasos scrollean por detrás. */}
      <div className="sticky bottom-0 -mx-5 mt-5 flex flex-col gap-3 bg-bg px-5 pb-[calc(1rem+var(--root-safe-bottom))] pt-3">
        <Button size="full" className="h-14 text-[17px] font-bold" onClick={() => void finder.start()}>
          Compartir mi ubicación y buscar
        </Button>
        <AutoShareSwitch variant="plain" enabled={finder.autoShare} saving={finder.isSavingAutoShare} onChange={finder.setAutoShare} />
      </div>
    </section>
  );
}

interface CrewViewProps {
  finder: CrewFinderView;
  entries: FinderEntry[];
  crewId: string;
  permissions: FinderPermissionsView;
  selectedId: string | null;
  onSelect: (userId: string) => void;
  onOpenShare: () => void;
  listHigh: boolean;
  onListHigh: (high: boolean) => void;
}

function CrewView({ finder, entries, crewId, permissions, selectedId, onSelect, onOpenShare, listHigh, onListHigh }: CrewViewProps) {
  const statusRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const desktop = useDesktop();
  const empty = entries.length === 0;
  const geometry = useSheetGeometry(statusRef, topRef, !desktop);
  const me = finder.myFix;
  const denied = finder.locationPermission === "denied";
  const searching = entries.filter((e) => e.kind === "searching");
  const sharingCount = entries.filter((e) => e.member.sharing).length;
  const anyLocated = entries.some((e) => e.reading.distance !== null);
  const legend = radarLegend(entries, me);
  const noCompass = !!me && finder.heading === null;

  // Estado del radar en una barra abajo, arriba de la lista (Mathi, 18/12: antes iba en el medio del radar).
  const status: { text: string; busy: boolean } | null = denied
    ? null
    : !me
      ? { text: "Buscando tu ubicación… Bajo techo puede tardar un poco.", busy: true }
      : empty
        ? { text: "Solo estás vos", busy: false }
        : sharingCount === 0
          ? { text: "Nadie más está compartiendo ahora", busy: false }
          : !anyLocated
            ? { text: "Buscando a tu crew…", busy: true }
            : null;
  const hint = denied
    ? "Igual podés avisarles que los estás buscando."
    : !me
      ? "Cuando tengamos tu ubicación vas a ver a cuántos metros está cada uno."
      : sharingCount === 0
        ? "Avisales: les llega una notificación para que abran root."
        : null;

  return (
    <section className="flex flex-col" style={desktop ? undefined : { paddingBottom: Math.max(0, geometry.viewport - geometry.lowTop) }}>
      <div ref={topRef} className="flex flex-col">
        <div ref={statusRef} className="flex min-h-11 items-center justify-between gap-3">
          <button
            type="button"
            onClick={onOpenShare}
            aria-label="Estás compartiendo tu ubicación. Ver opciones"
            className="flex h-9 shrink-0 items-center gap-2 rounded-full bg-surface pl-3 pr-3.5 text-[14px] font-semibold shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)] transition-transform before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent relative"
          >
            <span aria-hidden="true" className={cn("size-2 rounded-full", me ? "bg-accent" : "bg-ink-2")} />
            Compartiendo
            <ChevronDown className="size-3.5 text-ink-2" strokeWidth={2.4} aria-hidden="true" />
          </button>
          {me && finder.lastSyncAt !== null && (
            <p className="m-0 text-right text-[12px] tabular-nums text-ink-3" aria-live="off">
              {finder.now - finder.lastSyncAt > 3 * FINDER_POLL_MS
                ? "Sin conexión, reintentando…"
                : `Actualizado hace ${Math.max(0, Math.round((finder.now - finder.lastSyncAt) / 1000))} s`}
            </p>
          )}
        </div>

        {searching.map((entry) => (
          <SearchingYouCard key={entry.member.userId} entry={entry} onSelect={onSelect} />
        ))}

        <div className="relative mt-2">
          <FinderRadar
            variant="crew"
            me={me}
            heading={finder.heading}
            entries={entries}
            now={finder.now}
            onSelect={onSelect}
            selectedId={selectedId}
            dimmed={denied}
            className={searching.length > 0 ? "max-w-[min(270px,30dvh)]" : "max-w-[min(360px,43dvh)]"}
          />
          {denied && <LocationDeniedCard finder={finder} permissions={permissions} />}
        </div>

        {!denied && (noCompass || legend.halo || legend.exact) && (
          <ul className="m-0 mt-1 flex list-none flex-wrap items-center justify-center gap-x-[18px] gap-y-1 p-0 text-[12px] text-ink-2">
            {noCompass && (
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="text-[11px] font-extrabold text-ink">
                  N
                </span>
                Norte arriba, sin brújula
              </li>
            )}
            {legend.halo && (
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="size-4 rounded-full bg-[radial-gradient(circle,rgba(242,243,239,0.35)_0%,rgba(242,243,239,0.18)_45%,transparent_75%)]"
                />
                Margen del GPS
              </li>
            )}
            {legend.exact && (
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-3 rounded-full shadow-[inset_0_0_0_2px_#D4FF00]" />
                Distancia exacta
              </li>
            )}
          </ul>
        )}
        {status && <RadarStatusBar text={status.text} busy={status.busy} />}
      </div>

      {empty ? (
        <EmptyCrewCard crewId={crewId} desktop={desktop} lowTop={geometry.lowTop} />
      ) : (
        <CrewListSheet
          finder={finder}
          entries={entries}
          summary={`${sharingCount} de ${entries.length} ${sharingCount === 1 ? "comparte" : "comparten"}`}
          hint={hint}
          docked={desktop}
          lowTop={geometry.lowTop}
          highTop={geometry.highTop}
          high={listHigh}
          onHighChange={onListHigh}
          onSelect={onSelect}
        />
      )}
    </section>
  );
}

/**
 * "X te está buscando", compacto: no hace falta hacer nada (con esta pantalla abierta el teléfono ya le responde por
 * UWB) y "Ver dónde está" abre su ficha, que de cerca ya tiene "Localizar" primero (Mathi, 18/12).
 */
function SearchingYouCard({ entry, onSelect }: { entry: FinderEntry; onSelect: (userId: string) => void }) {
  const exact = entry.reading.mode === "uwb" && entry.distance;
  return (
    <div role="status" className="mt-2 flex flex-col gap-2 rounded-card bg-accent/[0.08] py-3.5 pl-4 pr-3.5 shadow-[inset_0_0_0_1px_rgba(212,255,0,0.35)]">
      <div className="flex items-center gap-3">
        <span className="relative size-10 shrink-0">
          <span aria-hidden="true" className="absolute -inset-1 rounded-full border-2 border-accent motion-safe:animate-[finder-ping_1.6s_cubic-bezier(.2,.6,.3,1)_infinite]" />
          <span aria-hidden="true" className="absolute inset-0 rounded-full shadow-[0_0_0_2px_#D4FF00]">
            <Avatar
              src={entry.member.avatarUrl ?? undefined}
              fallback={entry.name.charAt(0).toUpperCase()}
              className="size-full border-0 bg-[#2A2E35] text-[16px]"
            />
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[16px] font-bold leading-tight">{entry.short} te está buscando</span>
          {exact && <span className="text-[14px] font-semibold text-accent">Está a {entry.distance!.text}</span>}
        </span>
        <Button variant="secondary" size="sm" className="shrink-0 border-0" onClick={() => onSelect(entry.member.userId)}>
          Ver dónde está
        </Button>
      </div>
      <p className="m-0 text-[13px] leading-[1.45] text-[#C9CDD3]">
        No tenés que tocar nada: con esta pantalla abierta tu teléfono ya le responde. Si hay gente en el medio, levantalo.
      </p>
    </div>
  );
}

/** Sin permiso de ubicación: tarjeta sobre el radar apagado, con el botón que lo pide (o abre Ajustes). */
function LocationDeniedCard({ finder, permissions }: { finder: CrewFinderView; permissions: FinderPermissionsView }) {
  const missing = permissions.missing.find((m) => m.kind === "location");
  const activate = () => {
    if (missing?.state === "prompt") void permissions.requestMissing();
    else if (missing) void permissions.openSettings();
    else finder.retryLocation();
  };
  return (
    <div
      role="alert"
      className="absolute inset-x-4 top-1/2 z-10 flex -translate-y-1/2 flex-col items-center gap-2.5 rounded-hero bg-surface px-5 pb-5 pt-[22px] text-center shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14)]"
    >
      <MapPinOff className="size-[30px] text-ink" strokeWidth={2} aria-hidden="true" />
      <span className="text-[17px] font-bold leading-tight">root no tiene permiso de ubicación</span>
      <span className="text-[14px] leading-[1.45] text-ink-2">
        Sin tu ubicación, tu crew no te ve y no podemos decirte a cuántos metros está cada uno.
      </span>
      <Button className="mt-1.5 px-[22px] text-[16px] font-bold" onClick={activate} disabled={permissions.busy}>
        Activar ubicación
      </Button>
      <span className="text-[12px] text-ink-3">Solo «Mientras se usa la app». Nunca en segundo plano.</span>
    </div>
  );
}

/**
 * Barra de estado del radar, abajo del radar y arriba de la lista: buscando tu ubicación, nadie más comparte, etc. El
 * punto lima late mientras se busca; gris cuando es un estado quieto.
 */
function RadarStatusBar({ text, busy }: { text: string; busy: boolean }) {
  return (
    <p
      role="status"
      className="m-0 mx-auto mt-3 flex min-h-9 w-fit max-w-full items-center gap-2.5 rounded-full bg-surface px-4 py-2 text-[13px] leading-snug text-ink-2 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)]"
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 rounded-full",
          busy ? "bg-accent motion-safe:animate-[finder-breathe_1.4s_ease-in-out_infinite]" : "bg-ink-3",
        )}
      />
      {text}
    </p>
  );
}

/** La crew no tiene a nadie más: en lugar de la lista. */
function EmptyCrewCard({ crewId, desktop, lowTop }: { crewId: string; desktop: boolean; lowTop: number }) {
  return (
    <section
      className={cn(
        "flex flex-col items-center gap-2.5 bg-surface px-6 py-7 text-center",
        desktop ? "mt-6 rounded-hero" : "fixed inset-x-0 bottom-0 z-20 mx-auto max-w-xl rounded-t-hero pb-[calc(1.75rem+var(--root-safe-bottom))]",
      )}
      style={desktop ? undefined : { top: lowTop }}
    >
      <h2 className="m-0 text-[17px] font-bold">Todavía no hay nadie más en la crew</h2>
      <p className="m-0 text-[14px] leading-[1.45] text-ink-2">Cuando se sumen, los vas a ver acá si comparten su ubicación.</p>
      <Link
        href={`/crews/${crewId}`}
        className="mt-2 inline-flex h-12 items-center justify-center rounded-control bg-surface-2 px-[22px] text-[15px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        Ir a la crew
      </Link>
    </section>
  );
}
