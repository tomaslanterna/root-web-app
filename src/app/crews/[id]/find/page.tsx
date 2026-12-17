"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { BellRing, ChevronLeft, Compass, Crosshair, Info, LocateFixed, Smartphone } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { ErrorState } from "@/components/ui/ErrorState";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { CIRCLE_BUTTON } from "@/components/match/CrewRanking";
import { FinderArrow } from "@/components/match/finder/FinderArrow";
import { FinderRadar } from "@/components/match/finder/FinderRadar";
import { FinderSteps, type FinderStep } from "@/components/match/finder/FinderSteps";
import { AutoShareSwitch } from "@/components/match/finder/AutoShareSwitch";
import { FinderPermissionsSheet } from "@/components/match/finder/FinderPermissionsSheet";
import { useFinderPermissions } from "@/hooks/useFinderPermissions";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { hasFinderConsent, useCrewFinder, type CrewFinderView } from "@/hooks/useCrewFinder";
import {
  bearingDegrees,
  convergenceHint,
  formatAgo,
  formatDistance,
  GPS_CALCULATING_MAX_MS,
  gpsCalculating,
  gpsWithoutDirection,
  proximityLabel,
  uwbBlocker,
  screenAngle,
  withinGpsError,
  type FinderReading,
  type UwbDiagnostics,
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

export default function CrewFinderPage() {
  const { id } = useParams<{ id: string }>();
  const crewId = String(id);
  const goBack = useBackNavigation(`/crews/${crewId}`);
  const [targetId, setTargetId] = useTargetParam();
  const finder = useCrewFinder(crewId, targetId);
  const members = useMemo(() => finder.state?.members ?? [], [finder.state]);
  const target = targetId ? members.find((m) => m.userId === targetId) ?? null : null;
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

        {/* Todo lo que falta (ubicación, cámara en iPhone 14+, notificaciones, dispositivos cercanos), junto. */}
        {finder.active && <FinderPermissionsSheet permissions={permissions} />}

        {finder.active && !target && (
          <AutoShareSwitch
            className="mt-6"
            enabled={finder.autoShare}
            saving={finder.isSavingAutoShare}
            onChange={finder.setAutoShare}
          />
        )}

        {finder.active && (
          <div className="mt-6 flex flex-col items-center gap-2 text-center">
            <Button
              variant="danger"
              size="sm"
              onClick={() => void finder.stopSharing()}
              disabled={finder.isStopping || finder.isSavingAutoShare}
            >
              Dejar de compartir mi ubicación
            </Button>
            <p className="m-0 max-w-sm text-[12px] leading-snug text-ink-3">
              {finder.autoShare
                ? "Tu crew te ve con esta pantalla abierta o al abrir root en una fiesta con “voy”, y hasta 30 minutos después."
                : "Tu crew te ve mientras esta pantalla está abierta y hasta 30 minutos después."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

const FINDER_STEPS: FinderStep[] = [
  { title: "Compartí tu ubicación", body: "Solo la ve tu crew, y solo quien también comparte la suya. Nunca en segundo plano." },
  { title: "Acercate con el radar", body: "Desde lejos, el GPS te muestra dónde está cada uno y a cuántos metros." },
  { title: "Seguí la flecha", body: "A menos de unos 30 m, con iPhone 11 o posterior y root abierto, apunta exacto." },
];

function ConsentCard({ finder, members }: { finder: CrewFinderView; members: CrewFinderMember[] }) {
  const sharing = members.filter((m) => m.sharing);
  return (
    <section className="mt-2 flex flex-col gap-6">
      <div className="relative">
        <FinderRadar me={null} heading={null} members={[]} onSelect={() => undefined} sweep waitingLabel={null} />
        <span className="pointer-events-none absolute left-1/2 top-[calc(50%+16px)] -translate-x-1/2 label-mono text-ink-3">Vos</span>
      </div>
      <p className="m-0 -mt-2 text-center text-[13px] text-ink-2" aria-live="polite">
        {sharing.length === 0
          ? "Nadie de la crew está compartiendo todavía."
          : `${sharing.map(displayName).join(", ")} ${sharing.length === 1 ? "está compartiendo" : "están compartiendo"}.`}
      </p>
      <FinderSteps steps={FINDER_STEPS} />
      <div className="flex flex-col gap-3">
        <Button size="full" onClick={() => void finder.start()}>
          Compartir mi ubicación y buscar
        </Button>
        <AutoShareSwitch enabled={finder.autoShare} saving={finder.isSavingAutoShare} onChange={finder.setAutoShare} />
      </div>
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
  // Te mandó su token UWB sin que vos busques a nadie: tiene abierta la flecha hacia vos.
  const searchingYou = finder.capabilities?.supported ? members.filter((m) => m.live && m.uwbToken) : [];
  return (
    <section className="mt-2 flex flex-col gap-6">
      {finder.locationPermission === "denied" && <LocationDenied />}
      {searchingYou.map((member) => (
        <SearchingYouCard key={member.userId} finder={finder} member={member} onSelect={onSelect} />
      ))}
      <FinderRadar me={finder.myFix} heading={finder.heading} members={sharing} onSelect={onSelect} readingFor={finder.readingFor} />
      {finder.heading === null && finder.myFix && (
        <p className="m-0 -mt-3 flex items-center justify-center gap-1.5 text-[12px] text-ink-3">
          <Compass className="size-3.5" aria-hidden="true" /> Sin brújula: el norte queda arriba.
        </p>
      )}
      {sharing.some((member) => finder.readingFor(member).mode === "gps") && (
        <div className="-mt-2 flex justify-center">
          <GpsPrecisionNote uwb={!!finder.capabilities?.supported} />
        </div>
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

/**
 * Para el que es buscado: UWB necesita los dos teléfonos con root abierto y sin gente en el medio, así que también le
 * decimos a él qué hacer (Mathi, dic 2026: "que les aparezca a los 2").
 */
/** El mismo cartel para los dos teléfonos mientras se buscan (Mathi, dic 2026): levantarlo y moverlo despacio. */
const LIFT_AND_MOVE_TITLE = "Levantá el teléfono por encima de la gente y movelo suavemente";

function LiftAndMoveBanner({ name, detail }: { name: string; detail?: string | null }) {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-5 px-6" role="status">
      <span className="motion-safe:animate-[finder-lift_1.6s_ease-in-out_infinite]">
        <Smartphone className="size-16 text-accent motion-safe:animate-[finder-sway_1.8s_ease-in-out_infinite]" aria-hidden="true" />
      </span>
      <p className="m-0 text-balance font-display text-[28px] font-bold uppercase leading-[1.05] text-accent">{LIFT_AND_MOVE_TITLE}</p>
      <p className="m-0 max-w-xs text-[15px] leading-snug text-ink">
        {detail ? `${detail} ` : ""}A {name} le sale lo mismo: levántenlo los dos, con root abierto, hasta que aparezca la flecha.
      </p>
    </div>
  );
}

/**
 * Mientras la ubicación no es precisa (Mathi, dic 2026): mismo cartel y misma letra que el de levantar el teléfono, en
 * vez de una flecha o un "a menos de N m" que todavía pueden cambiar mucho.
 */
function CalculatingBanner() {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-5 px-6" role="status">
      <LocateFixed className="size-16 text-accent motion-safe:animate-[spin_3s_linear_infinite]" aria-hidden="true" />
      <p className="m-0 text-balance font-display text-[28px] font-bold uppercase leading-[1.05] text-accent">
        Estamos calculando la ubicación…
      </p>
      <p className="m-0 max-w-xs text-[15px] leading-snug text-ink">Puede demorar un momento.</p>
    </div>
  );
}

function SearchingYouCard({
  finder,
  member,
  onSelect,
}: {
  finder: CrewFinderView;
  member: CrewFinderMember;
  onSelect: (userId: string) => void;
}) {
  const reading = finder.readingFor(member);
  const exact = reading.mode === "uwb" && reading.distance !== null;
  return (
    <div role="status" className="flex flex-col items-center gap-3 rounded-card border border-accent/40 bg-accent/10 p-4 text-center">
      <div className="flex items-center gap-2.5">
        <Avatar src={member.avatarUrl ?? undefined} fallback={initial(member)} name={displayName(member)} size="sm" />
        <p className="m-0 font-display text-[19px] font-bold leading-tight text-accent">{displayName(member)} te está buscando</p>
      </div>
      <span className="motion-safe:animate-[finder-lift_1.6s_ease-in-out_infinite]">
        <Smartphone className="size-10 text-accent motion-safe:animate-[finder-sway_1.8s_ease-in-out_infinite]" aria-hidden="true" />
      </span>
      <p className="m-0 text-balance font-display text-[20px] font-bold uppercase leading-[1.1] text-accent">{LIFT_AND_MOVE_TITLE}</p>
      <p className="m-0 text-[14px] leading-snug text-ink">
        {exact ? `Está a ${formatDistance(reading.distance!)}. ` : ""}Dejá root abierto: a {displayName(member)} le sale lo mismo.
      </p>
      <Button type="button" size="sm" onClick={() => onSelect(member.userId)}>
        Buscarlo yo también
      </Button>
    </div>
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
    ? `${withinGpsError(reading!) ? `a menos de ${formatDistance(reading!.uncertainty!)}` : `a ${formatDistance(reading!.distance!)}`}${reading!.mode === "uwb" ? " · exacto" : ""} · ${member.lastSeenAt ? formatAgo(Date.parse(member.lastSeenAt), finder.now) : ""}`
    : member.sharing
      ? "Comparte, sin señal de GPS todavía"
      : member.autoShare
        ? "Comparte en las fiestas"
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
      {exactAvailable(finder, member, reading) && (
        <Button
          size="sm"
          onClick={() => onSelect(member.userId)}
          aria-label={`Ubicación exacta de ${displayName(member)}`}
        >
          <Crosshair className="size-4" aria-hidden="true" />
          Ubicación exacta
        </Button>
      )}
    </li>
  );
}

/** A esta distancia (GPS) ya conviene pasar a UWB: su alcance es de unos 10 a 30 m. */
const EXACT_RANGE_METERS = 30;

/**
 * "Ubicación exacta": UWB ya conectó con este amigo, o los dos tienen la pantalla abierta, están cerca y este iPhone
 * tiene UWB. Abre la flecha, que es la que arma la conexión UWB.
 */
/**
 * Que se sepa que por GPS es aproximado (Mathi, dic 2026: con los teléfonos a 3 m, adentro, el GPS marcaba 80 m). Con
 * UWB en este iPhone, se dice que de cerca pasa a la distancia exacta.
 */
function GpsPrecisionNote({ uwb }: { uwb: boolean }) {
  return (
    <p className="m-0 flex max-w-sm items-start justify-center gap-1.5 text-left text-[13px] leading-snug text-ink-2">
      <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden="true" />
      <span>
        Por GPS la ubicación puede no ser tan precisa, sobre todo bajo techo.
        {uwb ? " Al acercarte pasa a UWB, con precisión exacta." : ""}
      </span>
    </p>
  );
}

function exactAvailable(finder: CrewFinderView, member: CrewFinderMember, reading: FinderReading | null): boolean {
  if (!member.live || !member.sharing) return false;
  if (finder.uwbStatus(member.userId) === "running") return true;
  if (!finder.capabilities?.supported || finder.uwbStatus(member.userId) === "denied" || !reading || reading.distance === null) {
    return false;
  }
  return withinGpsError(reading) || reading.distance <= EXACT_RANGE_METERS;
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
  const [debugTaps, setDebugTaps] = useState(0);
  const uwb = finder.uwbStatus(member.userId);
  const hint = reading.mode === "uwb" ? convergenceHint(finder.convergence(member.userId) ?? []) : null;
  const closeByGps = withinGpsError(reading);
  // Más cerca que el doble del error: el GPS no sabe para qué lado está (adentro marcaba 29 m a menos de 1 m).
  const noGpsDirection = gpsWithoutDirection(reading);
  // Sin brújula (navegador sin permiso, Android sin sensor): la flecha queda orientada al norte, con la N marcada.
  const northUp = reading.mode === "gps" && finder.heading === null && !!finder.myFix && !!member.location;
  const arrowAngle = noGpsDirection ? null : northUp ? bearingDegrees(finder.myFix!, member.location!) : reading.angle;
  const north = reading.mode === "gps" ? (finder.heading === null ? 0 : screenAngle(0, finder.heading)) : null;

  let mode: string;
  if (reading.mode === "uwb") mode = reading.angle === null ? "UWB: distancia exacta, mové el teléfono para la dirección" : "UWB: dirección y distancia exactas";
  else if (reading.mode === "gps") mode = `GPS, ±${Math.round(reading.uncertainty ?? 0)} m`;
  else mode = member.sharing ? "Esperando su ubicación" : "No está compartiendo";

  const diagnostics = finder.uwbDiagnostics(member);
  const blocker = uwbBlocker(diagnostics);
  const trend = reading.mode === "uwb" && reading.angle === null ? finder.trend(member.userId) : null;
  // La flecha no aparece porque falta la dirección y la cámara puede darla moviendo el teléfono.
  const moveToConverge =
    reading.mode === "uwb" && reading.angle === null && diagnostics.cameraAssistance && !diagnostics.direction && !finder.cameraNeeded && !diagnostics.cameraDisabled;

  // Ubicación todavía imprecisa (o falta la de alguno): "Estamos calculando la ubicación", como mucho
  // GPS_CALCULATING_MAX_MS seguidos (bajo techo puede no mejorar nunca). Después sigue lo de siempre.
  const calculatingNow =
    !moveToConverge &&
    // Con su pantalla cerrada su ubicación no va a mejorar: ahí sigue el "no tiene root abierto, avisale".
    member.live &&
    finder.locationPermission !== "denied" &&
    gpsCalculating({
      reading,
      me: finder.myFix,
      friend: member.location ? { lat: member.location.lat, lng: member.location.lng, accuracy: member.location.accuracy } : null,
    });
  const [calculatingSince, setCalculatingSince] = useState<number | null>(null);
  if (calculatingNow && calculatingSince === null) setCalculatingSince(finder.now);
  else if (!calculatingNow && calculatingSince !== null) setCalculatingSince(null);
  const calculating = calculatingNow && (calculatingSince === null || finder.now - calculatingSince < GPS_CALCULATING_MAX_MS);

  // Dentro del error del GPS y todavía sin UWB: lo que más ayuda es levantar los dos teléfonos (la gente tapa la señal).
  const liftUp =
    !calculating &&
    !moveToConverge &&
    reading.mode !== "uwb" &&
    member.live &&
    diagnostics.plugin &&
    diagnostics.supported &&
    !diagnostics.permissionDenied &&
    // Solo cuando el GPS ya no puede dar dirección: si todavía puede, se deja su flecha (dic 2026, tapaba la flecha).
    noGpsDirection;

  let help: string | null = null;
  if (!member.live) help = `${displayName(member)} no tiene root abierto. Avisale para que abra esta pantalla.`;
  else if (noGpsDirection && diagnostics.supported)
    help = `${closeByGps ? `Están a menos de ${Math.round(reading.uncertainty ?? 0)} m y el GPS ya no sirve` : "A esta distancia el GPS no sabe para qué lado está"}. ${blocker ?? "Conectando la flecha exacta…"}`;
  else if (uwb === "denied") help = "Para la flecha exacta, permití \"Interacción con dispositivos cercanos\" para root en Ajustes.";
  // Cerca pero sin UWB todavía: se dice en qué paso se trabó (antes solo salía dentro del error del GPS).
  else if (reading.mode === "gps" && diagnostics.supported && blocker && (reading.distance ?? Infinity) <= 30) help = blocker;
  else if (northUp) help = "Sin brújula: la flecha marca el rumbo respecto del norte (la N). Girá hasta que la N apunte al norte.";
  else if (noGpsDirection) help = "Están tan cerca que el GPS no los distingue. Acérquense con root abierto: con iPhone la flecha pasa a ser exacta.";
  else if (reading.mode === "gps" && uwb === "waiting") help = "Cuando estén a unos 30 m, la flecha pasa a UWB y se vuelve exacta.";

  return (
    <section className="mt-4 flex flex-col items-center gap-5 text-center">
      <div className="flex items-center gap-3">
        <Avatar src={member.avatarUrl ?? undefined} fallback={initial(member)} name={displayName(member)} size="md" />
        <button
          type="button"
          onClick={() => setDebugTaps((n) => n + 1)}
          className={cn("rounded-full px-2.5 py-1 text-[12px] font-semibold", reading.mode === "uwb" ? "bg-accent text-on-accent" : "bg-surface-2 text-ink-2")}
        >
          {mode}
        </button>
      </div>
      {/* Arriba de todo, así se ve sin bajar (en el teléfono que busca quedaba abajo de la flecha). */}
      {debugTaps >= 5 && <UwbDiagnosticsPanel diagnostics={diagnostics} blocker={blocker} />}

      {/* UWB conectado sin dirección todavía (iPhone 14+: la cámara tiene que converger): hasta que aparezca la flecha. */}
      {calculating ? (
        <CalculatingBanner />
      ) : liftUp || moveToConverge ? (
        <LiftAndMoveBanner name={displayName(member)} detail={moveToConverge && hint && !/de lado a lado/.test(hint) ? hint : null} />
      ) : (
      <FinderArrow
        angle={arrowAngle}
        precise={reading.mode === "uwb"}
        heat={heatFor(reading.distance)}
        north={north}
      />
      )}

      <div className="flex flex-col items-center gap-1" aria-live="polite">
        <span className="num-mono text-[44px] font-semibold leading-none">
          {reading.distance === null ? "—" : closeByGps ? `< ${Math.round(reading.uncertainty ?? 0)} m` : formatDistance(reading.distance)}
        </span>
        <span className="text-[15px] text-ink-2">
          {trend === "closer" ? "Más cerca: seguí así" : trend === "farther" ? "Te estás alejando: probá para otro lado" : proximityLabel(reading.distance)}
        </span>
        {member.location && reading.mode === "gps" && (
          <span className="text-[12px] text-ink-3">Su ubicación: {formatAgo(Date.parse(member.location.at), finder.now)}</span>
        )}
      </div>

      {reading.mode === "gps" && !calculating && <GpsPrecisionNote uwb={diagnostics.supported} />}
      {!moveToConverge && !calculating && (hint || help) && (
        <p className="m-0 max-w-sm text-[13px] leading-snug text-ink-2">{hint ?? help}</p>
      )}
      {!member.live && <PingButton finder={finder} member={member} />}
    </section>
  );
}

/**
 * Para las pruebas: en qué paso está la conexión UWB con este amigo. Oculto: aparece tocando 5 veces la etiqueta de
 * arriba ("GPS ±…" / "UWB…"); Mathi pidió sacarlo de la vista (dic 2026), pero sin él no se puede saber por qué no conecta.
 */
function UwbDiagnosticsPanel({ diagnostics: d, blocker }: { diagnostics: UwbDiagnostics; blocker: string | null }) {
  const rows: [string, string][] = [
    ["Este iPhone", d.supported ? `UWB sí · dirección ${d.direction ? "sí" : d.cameraAssistance ? "con cámara" : "no"}` : "sin UWB"],
    ["Permiso cercanos", d.permissionDenied ? "negado" : "ok"],
    [
      "Bluetooth",
      d.bluetooth === "on"
        ? "prendido"
        : d.bluetooth === "off"
          ? "apagado"
          : d.bluetooth === "prompt"
            ? "sin permiso para saberlo"
            : d.bluetooth === "denied"
              ? "permiso negado (no se sabe)"
              : "? (build sin el dato)",
    ],
    ["Amigo con la pantalla abierta", d.friendLive ? "sí" : "no"],
    ["Mi token enviado", d.myTokenSent ? "sí" : "no"],
    ["Token del amigo", d.friendToken ? "sí" : "no"],
    ["Sesión", d.started ? d.nativeState ?? "corriendo" : "sin arrancar"],
    ["Última lectura", d.lastReadingMs === null ? "nunca" : `hace ${(d.lastReadingMs / 1000).toFixed(1)} s`],
    ["Dirección", d.hasDirection ? "sí" : d.convergence?.length ? `no (${d.convergence.join(", ")})` : "no"],
  ];
  if (d.cameraAssistance && !d.direction) {
    const permission = d.cameraPermission === "granted" ? "permiso ok" : d.cameraPermission === "denied" ? "sin permiso" : d.cameraPermission === "prompt" ? "sin preguntar" : "permiso ?";
    // Sin fallas la cámara no arranca con la sesión: se suma recién cuando UWB ya midió la distancia ("+ cámara" en Eventos).
    rows.push(["Cámara", `${d.cameraDisabled ? "desactivada (falló)" : "se suma con la distancia"} · ${permission}`]);
  }
  if (typeof d.appSessions === "number") rows.push(["Sesiones UWB de root", `${d.appSessions} en este teléfono`]);
  if (d.history?.length) rows.push(["Eventos", d.history.join(" → ")]);
  if (d.waitingForIosMs !== undefined) {
    rows.push(["Esperando a iOS", `${Math.round(d.waitingForIosMs / 1000)} s de 120 (sin rearmarla, para ver si la retoma sola)`]);
  }
  if (d.resets) rows.push(["Rearmada sola", `${d.resets} ${d.resets === 1 ? "vez" : "veces"} (sin lecturas)`]);
  if (d.error) rows.push(["Error", d.error]);
  return (
    <details open className="w-full max-w-sm rounded-card border border-line bg-surface p-3 text-left text-[12px] text-ink-2">
      <summary className="cursor-pointer select-none font-semibold text-ink">Diagnóstico UWB</summary>
      {blocker && <p className="mb-0 mt-2 text-ink">{blocker}</p>}
      <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-3">{label}</dt>
            <dd className="m-0 num-mono">{value}</dd>
          </div>
        ))}
      </dl>
    </details>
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
