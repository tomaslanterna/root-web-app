"use client";

import { useCallback, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { BellRing, ChevronLeft, Compass, LocateFixed, Radar, Radio } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { ErrorState } from "@/components/ui/ErrorState";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { CIRCLE_BUTTON } from "@/components/match/CrewRanking";
import { FinderArrow } from "@/components/match/finder/FinderArrow";
import { FinderRadar } from "@/components/match/finder/FinderRadar";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useCrewFinder, type CrewFinderView } from "@/hooks/useCrewFinder";
import {
  bearingDegrees,
  convergenceHint,
  formatAgo,
  formatDistance,
  proximityLabel,
  screenAngle,
  withinGpsError,
  type FinderReading,
} from "@/lib/crewFinder";
import { cn } from "@/lib/utils";
import type { CrewFinderMember } from "@/types/crewFinder";

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/** Amigo seleccionado en la URL (`?u=<userId>`), para que el aviso "te está buscando" abra la flecha directo. */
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

function initial(member: CrewFinderMember) {
  return displayName(member).charAt(0).toUpperCase();
}

function heatFor(distance: number | null) {
  if (distance === null) return 0;
  return Math.max(0, Math.min(1, 1 - Math.log1p(distance) / Math.log1p(60)));
}

export default function CrewFinderPage() {
  const { id } = useParams<{ id: string }>();
  const crewId = String(id);
  const goBack = useBackNavigation(`/crews/${crewId}`);
  const [targetId, setTargetId] = useTargetParam();
  const finder = useCrewFinder(crewId, targetId);
  const members = useMemo(() => finder.state?.members ?? [], [finder.state]);
  const target = targetId ? members.find((m) => m.userId === targetId) ?? null : null;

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
    <div className="min-h-[100dvh] bg-bg text-ink pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <div className="mx-auto w-full max-w-xl px-5">
        <header className="sticky top-0 z-30 -mx-5 flex items-center gap-3 bg-bg/95 px-5 pb-3 pt-[calc(0.75rem+var(--root-safe-top))] backdrop-blur-md md:pt-6">
          <SwipeBack onBack={target ? () => setTargetId(null) : goBack} />
          <button
            type="button"
            onClick={target ? () => setTargetId(null) : goBack}
            aria-label={target ? "Ver a toda la crew" : "Volver a la crew"}
            className={CIRCLE_BUTTON}
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="m-0 min-w-0 flex-1 truncate font-display text-[22px]">
            {target ? `Buscando a ${displayName(target)}` : "Buscar a tu crew"}
          </h1>
        </header>

        {!finder.active ? (
          <ConsentCard finder={finder} members={members} />
        ) : target ? (
          <TargetView finder={finder} member={target} />
        ) : (
          <CrewView finder={finder} members={members} onSelect={setTargetId} />
        )}

        {finder.active && (
          <div className="mt-8 flex flex-col items-center gap-2 text-center">
            <Button variant="danger" size="sm" onClick={() => void finder.stopSharing()} disabled={finder.isStopping}>
              Dejar de compartir mi ubicación
            </Button>
            <p className="m-0 max-w-sm text-[12px] leading-snug text-ink-3">
              Tu crew te ve mientras esta pantalla está abierta y hasta 30 minutos después.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ConsentCard({ finder, members }: { finder: CrewFinderView; members: CrewFinderMember[] }) {
  const sharing = members.filter((m) => m.sharing);
  return (
    <section className="mt-4 flex flex-col gap-5">
      <div className="rounded-card border border-line bg-surface p-5">
        <span className="mb-4 flex size-12 items-center justify-center rounded-full bg-accent/15 text-accent">
          <Radar className="size-6" aria-hidden="true" />
        </span>
        <h2 className="m-0 text-xl font-semibold">Encontrá a tu crew en la fiesta</h2>
        <p className="mb-0 mt-2 text-[15px] leading-normal text-ink-2">
          Desde lejos te mostramos dónde está cada uno con el GPS. A menos de unos 30 m, si los dos tienen un iPhone 11 o
          posterior con root abierto, la flecha apunta exacto, al centímetro.
        </p>
        <ul className="mb-0 mt-4 flex flex-col gap-2 pl-0 text-[13px] text-ink-2">
          <li className="flex gap-2"><LocateFixed className="size-4 shrink-0 text-ink-3" aria-hidden="true" />Solo la ve tu crew, y solo quien también comparte la suya.</li>
          <li className="flex gap-2"><Radio className="size-4 shrink-0 text-ink-3" aria-hidden="true" />Se comparte con esta pantalla abierta, nunca en segundo plano, y se deja de ver 30 min después.</li>
        </ul>
        <Button className="mt-5" size="full" onClick={() => void finder.start()}>
          Compartir mi ubicación y buscar
        </Button>
      </div>
      <p className="m-0 text-[13px] text-ink-2">
        {sharing.length === 0
          ? "Nadie de la crew está compartiendo todavía."
          : `${sharing.map(displayName).join(", ")} ${sharing.length === 1 ? "está compartiendo" : "están compartiendo"}.`}
      </p>
    </section>
  );
}

function CrewView({
  finder,
  members,
  onSelect,
}: {
  finder: CrewFinderView;
  members: CrewFinderMember[];
  onSelect: (userId: string) => void;
}) {
  const sharing = members.filter((m) => m.location);
  const others = members.filter((m) => !m.location);
  return (
    <section className="mt-2 flex flex-col gap-6">
      {finder.locationPermission === "denied" && <LocationDenied />}
      <FinderRadar me={finder.myFix} heading={finder.heading} members={sharing} onSelect={onSelect} />
      {finder.heading === null && finder.myFix && (
        <p className="m-0 -mt-3 flex items-center justify-center gap-1.5 text-[12px] text-ink-3">
          <Compass className="size-3.5" aria-hidden="true" /> Sin brújula: el norte queda arriba.
        </p>
      )}
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {sharing.map((member) => (
          <MemberRow key={member.userId} finder={finder} member={member} reading={finder.readingFor(member)} onSelect={onSelect} />
        ))}
        {others.map((member) => (
          <MemberRow key={member.userId} finder={finder} member={member} reading={null} onSelect={onSelect} />
        ))}
      </ul>
      {members.length === 0 && <p className="m-0 text-center text-sm text-ink-2">Todavía no hay nadie más en la crew.</p>}
    </section>
  );
}

function MemberRow({
  finder,
  member,
  reading,
  onSelect,
}: {
  finder: CrewFinderView;
  member: CrewFinderMember;
  reading: FinderReading | null;
  onSelect: (userId: string) => void;
}) {
  const located = !!reading && reading.distance !== null;
  const status = located
    ? `${formatDistance(reading!.distance!)}${reading!.mode === "uwb" ? " · exacto" : ""} · ${member.lastSeenAt ? formatAgo(Date.parse(member.lastSeenAt), finder.now) : ""}`
    : member.sharing
      ? "Comparte, sin señal de GPS todavía"
      : "No está compartiendo";
  return (
    <li className="flex items-center gap-3 rounded-card border border-line bg-surface p-3">
      <button
        type="button"
        onClick={() => onSelect(member.userId)}
        disabled={!member.sharing}
        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default focus-visible:outline-2 focus-visible:outline-accent rounded-control"
      >
        <span className={cn("rounded-full p-[2px]", member.live ? "bg-accent" : "bg-transparent")}>
          <Avatar src={member.avatarUrl ?? undefined} fallback={initial(member)} name={displayName(member)} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-[15px] font-semibold">{displayName(member)}</span>
          <span className="truncate text-[13px] text-ink-2">{status}</span>
        </span>
      </button>
      {!member.live && <PingButton finder={finder} member={member} />}
    </li>
  );
}

function PingButton({ finder, member }: { finder: CrewFinderView; member: CrewFinderMember }) {
  const [failed, setFailed] = useState(false);
  const sent = finder.pingedRecently(member.userId);
  return (
    <Button
      variant="secondary"
      size="sm"
      disabled={sent}
      onClick={() => {
        setFailed(false);
        finder.ping(member.userId).catch(() => setFailed(true));
      }}
      aria-label={`Avisarle a ${displayName(member)} que lo estás buscando`}
    >
      <BellRing className="size-4" aria-hidden="true" />
      {failed ? "Reintentar" : sent ? "Avisado" : "Avisarle"}
    </Button>
  );
}

function TargetView({ finder, member }: { finder: CrewFinderView; member: CrewFinderMember }) {
  const reading = finder.readingFor(member);
  const uwb = finder.uwbStatus(member.userId);
  const hint = reading.mode === "uwb" ? convergenceHint(finder.convergence(member.userId) ?? []) : null;
  const closeByGps = withinGpsError(reading);
  // Sin brújula (navegador sin permiso, Android sin sensor): la flecha queda orientada al norte, con la N marcada.
  const northUp = reading.mode === "gps" && finder.heading === null && !!finder.myFix && !!member.location;
  const arrowAngle = closeByGps ? null : northUp ? bearingDegrees(finder.myFix!, member.location!) : reading.angle;
  const north = reading.mode === "gps" ? (finder.heading === null ? 0 : screenAngle(0, finder.heading)) : null;

  let mode: string;
  if (reading.mode === "uwb") mode = reading.angle === null ? "UWB: distancia exacta, mové el teléfono para la dirección" : "UWB: dirección y distancia exactas";
  else if (reading.mode === "gps") mode = `GPS, ±${Math.round(reading.uncertainty ?? 0)} m`;
  else mode = member.sharing ? "Esperando su ubicación" : "No está compartiendo";

  let help: string | null = null;
  if (!member.live) help = `${displayName(member)} no tiene root abierto. Avisale para que abra esta pantalla.`;
  else if (uwb === "denied") help = "Para la flecha exacta, permití \"Interacción con dispositivos cercanos\" para root en Ajustes.";
  else if (northUp) help = "Sin brújula: la flecha marca el rumbo respecto del norte (la N). Girá hasta que la N apunte al norte.";
  else if (closeByGps) help = "Están tan cerca que el GPS no los distingue. Acérquense con root abierto: con iPhone la flecha pasa a ser exacta.";
  else if (reading.mode === "gps" && uwb === "waiting") help = "Cuando estén a unos 30 m, la flecha pasa a UWB y se vuelve exacta.";

  return (
    <section className="mt-4 flex flex-col items-center gap-5 text-center">
      <div className="flex items-center gap-3">
        <Avatar src={member.avatarUrl ?? undefined} fallback={initial(member)} name={displayName(member)} size="md" />
        <span className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", reading.mode === "uwb" ? "bg-accent text-on-accent" : "bg-surface-2 text-ink-2")}>
          {mode}
        </span>
      </div>

      <FinderArrow
        angle={arrowAngle}
        precise={reading.mode === "uwb"}
        heat={heatFor(reading.distance)}
        north={north}
      />

      <div className="flex flex-col items-center gap-1" aria-live="polite">
        <span className="num-mono text-[44px] font-semibold leading-none">
          {reading.distance === null ? "—" : closeByGps ? `< ${Math.round(reading.uncertainty ?? 0)} m` : formatDistance(reading.distance)}
        </span>
        <span className="text-[15px] text-ink-2">{proximityLabel(reading.distance)}</span>
        {member.location && reading.mode === "gps" && (
          <span className="text-[12px] text-ink-3">Su ubicación: {formatAgo(Date.parse(member.location.at), finder.now)}</span>
        )}
      </div>

      {(hint || help) && <p className="m-0 max-w-sm text-[13px] leading-snug text-ink-2">{hint ?? help}</p>}
      {!member.live && <PingButton finder={finder} member={member} />}
    </section>
  );
}

function LocationDenied() {
  return (
    <p role="alert" className="m-0 rounded-card border border-line bg-surface p-3 text-[13px] text-ink-2">
      root no tiene permiso de ubicación. Activalo en Ajustes → root → Ubicación (“Mientras se usa la app”) para que tu
      crew te encuentre.
    </p>
  );
}
