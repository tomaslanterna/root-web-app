"use client";

import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useRouter, useSearchParams } from "next/navigation";
import { parseEventRealDate } from "@/hooks/useDanceSync";
import { ArrowUpRight, ChevronLeft, FlaskConical, MapPin, Share, Users } from "lucide-react";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { FollowedAttendeesModal } from "@/components/events/FollowedAttendeesModal";
import { EventFlyerCard, EventFlyerGlow, EventFlyerHero } from "@/components/events/EventFlyer";
import { EventDetailSkeleton } from "@/components/events/EventDetailSkeleton";
import { EventLiveRankingCard } from "@/components/events/EventLiveRankingModal";
import { EventRRPPsSection, RrppSheet } from "@/components/events/EventRRPPsSection";
import { SectionLabel, SectionSkeleton, glassPillInner } from "@/components/events/detail/DetailBits";
import { EventDetailHeader } from "@/components/events/detail/EventDetailHeader";
import { EventLineup } from "@/components/events/detail/EventLineup";
import { EventEntryRules } from "@/components/events/detail/EventRules";
import { EventSocialLine } from "@/components/events/detail/EventSocialLine";
import { EventTicketBar, FloatingTicketBar } from "@/components/events/detail/EventTicketBar";
import { EventTicketsBoard } from "@/components/events/detail/EventTicketsBoard";
import { EventTicketsSheet } from "@/components/events/detail/EventTicketsSheet";
import { EventWhen } from "@/components/events/detail/EventWhen";
import { GoWithCrewSheet } from "@/components/events/detail/GoWithCrewSheet";
import { CommentSection } from "@/components/ui/CommentSection";
import { ErrorState } from "@/components/ui/ErrorState";
import { isNetworkError } from "@/lib/apiErrors";
import { useMutation } from "@/hooks/useMutation";
import { eventsApi, knownEventId } from "@/services/events";
import { eventPreview } from "@/lib/eventPreview";
import type { Event, EventRRPP } from "@/types/events";
import { useAuth } from "@/context/AuthContext";
import { badgeReviewHref } from "@/lib/badgeReviewLink";
import { useEventReviewLink } from "@/hooks/useEventReviewLink";
import { useEventTempCrews } from "@/hooks/useTempCrews";
import { EventTempCrewsSection, EventTempCrewsSkeleton } from "@/components/match/EventTempCrewsSection";
import type { TempCrewEventRef } from "@/types/tempCrews";
import { EventAftersSection } from "@/components/afters/EventAftersSection";
import { useCanonicalEventUrl } from "@/hooks/useEventId";
import { useFlyerRatio } from "@/hooks/useFlyerRatio";
import { appUrl, shareLink } from "@/lib/share";
import { eventPath } from "@/lib/eventPath";
import { barPrice, entryWithoutTicketera, eventDayLabel, eventDayParts, placeParts, eventLongDateLabel, ticketsGoDirect, tierRows } from "@/lib/eventDetail";
import { loginHref } from "@/lib/loginDestination";
import { openTicketera } from "@/lib/ticketExit";
import { useEventRsvp, type RsvpPatch } from "@/hooks/useEventRsvp";
import { canUseRrppTools } from "@/lib/rrppPermissions";
import { rrppLink } from "@/lib/rrppReferral";
import { shareCaption } from "@/lib/rrppShareCard";
import { createEventShareCard } from "@/services/rrppShare";
import { RrppShareSheet } from "@/components/rrpp/RrppShareSheet";

const fallbackBanner =
  "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?q=80&w=1200&auto=format&fit=crop";

/** Eventos ya abiertos: al volver a entrar a uno se ve al instante y se actualiza por detrás, sin pasar por el skeleton. */
const openedEvents = new Map<string, Event>();

export default function EventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = useAuth();
  const router = useRouter();
  // RRPP y ADMIN comparten con su link (?rp=) y la imagen con QR; el resto, el link de siempre.
  const rrppAlias = canUseRrppTools(user) ? user?.username ?? null : null;
  const [showRrppShare, setShowRrppShare] = useState(false);
  const searchParams = useSearchParams();
  const origin = searchParams.get("origin");
  // Volver de verdad en el historial (si no, desde el buscador quedaba un bucle evento ↔ buscador);
  // `origin` solo se usa si se entró directo, sin pantalla previa en la app.
  const goBack = useBackNavigation(origin || "/events");
  const { id: eventId } = use(params);
  // Primero el detalle ya abierto; si no, el evento de la tarjeta que se tocó en el home (vista previa), así la
  // pantalla aparece sin skeleton y se completa cuando llega el detalle.
  const [event, setEvent] = useState<Event | null>(() => openedEvents.get(eventId) ?? eventPreview<Event>(eventId));
  const [hasLoaded, setHasLoaded] = useState(() => openedEvents.has(eventId) || eventPreview(eventId) != null);
  // true hasta que llega el detalle: la vista previa no trae artistas, afters, crews temporales ni RRPPs.
  const [isPreview, setIsPreview] = useState(() => !openedEvents.has(eventId) && eventPreview(eventId) != null);
  const [isAttendeesOpen, setIsAttendeesOpen] = useState(false);
  const reviewLink = useEventReviewLink(event, !!user?.username);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [isTicketsOpen, setIsTicketsOpen] = useState(false);
  const [isCrewOpen, setIsCrewOpen] = useState(false);
  const [isRrppOpen, setIsRrppOpen] = useState(false);
  // Queda el último mientras su hoja se cierra.
  const [selectedRrpp, setSelectedRrpp] = useState<EventRRPP | null>(null);

  // Con cacheComponents la pantalla queda guardada al irse (al chat, a la ticketera, al perfil): al volver, sin hojas.
  useLayoutEffect(
    () => () => {
      setIsTicketsOpen(false);
      setIsCrewOpen(false);
      setIsRrppOpen(false);
      setIsAttendeesOpen(false);
    },
    [],
  );

  // El mismo "Voy" de la home: marca al instante, vuelve atrás si falla y sin sesión lleva a ingresar.
  const patchRsvp = useCallback((id: string, patch: RsvpPatch) => {
    setEvent((current) => (current && current.id === id ? { ...current, ...patch } : current));
  }, []);
  const { setGoing, isLoggedIn } = useEventRsvp(patchRsvp);

  const [loadFailedOffline, setLoadFailedOffline] = useState(false);
  // Si el póster no carga (sin red, URL vencida) se deja el fondo liso en vez del ícono roto con el texto alternativo.
  const [bannerFailed, setBannerFailed] = useState(false);
  const { mutate: fetchEvent } = useMutation<Event, string>(
    // Si se tocó la tarjeta en el home, el pedido ya salió en ese momento: se usa ese en vez de hacer otro.
    async (id) => {
      const pending = eventsApi.takeEventDetailRequest(id);
      if (pending) {
        try {
          return await pending;
        } catch {
          // Falló el adelantado: se pide de nuevo como siempre.
        }
      }
      return eventsApi.getEventById(id);
    },
    {
      onSuccess: (response) => {
        // La URL puede traer el UUID o el slug: se guarda con los dos para volver a entrar al instante.
        openedEvents.set(eventId, response);
        openedEvents.set(response.id, response);
        if (response.slug) openedEvents.set(response.slug, response);
        setEvent(response);
        setIsPreview(false);
        setLoadFailedOffline(false);
        setHasLoaded(true);
      },
      onError: (error) => {
        // Si quedó la vista previa, las crews temporales se piden aparte en vez de esperar un detalle que no llegó.
        setIsPreview(false);
        setLoadFailedOffline(isNetworkError(error));
        setHasLoaded(true);
      },
    },
  );

  useEffect(() => {
    void fetchEvent(eventId).catch(() => undefined);
  }, [eventId, fetchEvent]);

  // Link viejo con el UUID: la URL pasa a /events/<slug> apenas llega el evento.
  useCanonicalEventUrl(eventId, event);

  const handleShare = () => {
    if (rrppAlias && event) {
      setShowRrppShare(true);
      return;
    }
    void shareLink({
      title: event?.title || "Evento en root",
      text: event?.title ? `Mirá este evento: ${event.title}` : undefined,
      url: appUrl(event ? eventPath(event) : window.location.pathname),
    });
  };

  let googleMapsUrl = "#";
  if (event) {
    if (event.latitude != null && event.longitude != null) {
      googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${event.latitude},${event.longitude}`;
    } else {
      googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`;
    }
  }

  const ticketTiers = useMemo(() => (event?.ticketTiers ? tierRows(event.ticketTiers) : null), [event]);

  // Crews temporales: si el backend no tiene el endpoint, la sección no aparece.
  // Con la vista previa todavía no se sabe si el detalle trae el resumen: se espera al detalle (si no, se pediría aparte).
  const tempCrewEvent = useMemo<TempCrewEventRef | null>(
    () =>
      event && !isPreview
        ? { id: event.id, slug: event.slug, title: event.title, date: event.date, location: event.location, cinematicBannerUrl: event.cinematicBannerUrl }
        : null,
    [event, isPreview],
  );
  // Si el detalle del evento ya trae el resumen (`event.tempCrews`), no hay otra llamada. Siempre con el id:
  // la URL puede traer el slug.
  const tempCrews = useEventTempCrews(event?.id ?? knownEventId(eventId) ?? "", tempCrewEvent, 3, event?.tempCrews);

  const banner = event ? event.cinematicBannerUrl?.trim() || fallbackBanner : null;
  const flyer = useFlyerRatio(banner);
  const flyerFailed = bannerFailed || flyer.failed;

  // Hasta que llega la primera respuesta (acierte o falle) se ve el skeleton. No alcanza con `isLoading` del
  // hook: arranca en false y el efecto que dispara la carga corre después del primer render, que mostraba
  // un instante "No encontramos este evento" antes de volver al skeleton.
  if (!hasLoaded) {
    return <EventDetailSkeleton />;
  }

  if (!event) {
    return (
      <ErrorState
        kind={loadFailedOffline ? "network" : "not_found"}
        notFoundTitle="No encontramos este evento"
        notFoundText="Puede que el evento ya haya terminado o que el link ya no esté disponible."
        onRetry={() => void fetchEvent(eventId).catch(() => undefined)}
        backLabel="Volver a eventos"
        backHref="/events"
      />
    );
  }

  // Se conoce el evento pero todavía no la forma de su flyer: un instante más de skeleton, para no saltar después.
  if (!banner || flyer.ratio == null) {
    return <EventDetailSkeleton />;
  }

  const eventDate = parseEventRealDate(event.date);
  const hasValidDate = !Number.isNaN(eventDate.getTime());
  const formatHour = (date: Date) =>
    new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Montevideo" }).format(date);
  const endDate = event.endDate ? parseEventRealDate(event.endDate) : null;
  const dayLabel = hasValidDate ? eventDayLabel(eventDate) : event.date;
  const startHour = hasValidDate ? formatHour(eventDate) : null;
  const dateLine = [dayLabel, startHour].filter(Boolean).join(" · ");
  const endHour = endDate && !Number.isNaN(endDate.getTime()) ? formatHour(endDate) : null;
  const doors = startHour && endHour ? `${startHour} a ${endHour}` : startHour;
  const place = event.location?.trim() ?? "";

  // Sin ticket_url no hay ticketera: la barra dice cómo se entra ("Entradas en puerta") y deja Voy.
  const ticketUrl = event.ticketUrl?.trim() || null;
  const rrpps = event.rrpps ?? [];
  const goesDirect = ticketsGoDirect(ticketTiers?.length ?? 0, rrpps.length);
  const goToTicketera = () => {
    if (!ticketUrl) return;
    setIsTicketsOpen(false);
    openTicketera({
      url: ticketUrl,
      eventId: event.id,
      origin: "ticketera",
      tier: ticketTiers?.length === 1 ? ticketTiers[0].name : undefined,
    });
  };
  const openRrpp = (rrpp: EventRRPP) => {
    setIsTicketsOpen(false);
    setSelectedRrpp(rrpp);
    setIsRrppOpen(true);
  };
  const signupHref = `/rrpp/sumarme?event=${encodeURIComponent(event.id)}`;

  const description = event.description?.trim() ?? "";
  const { name: placeName, address: placeAddress } = placeParts(place);
  const entry = entryWithoutTicketera(event, rrpps.some((rrpp) => rrpp.ticketUrl?.trim()));
  const price = ticketUrl ? barPrice(ticketTiers ?? [], event.price) : entry;

  const going = event.userRsvp === "going";
  const bar = {
    going,
    onToggleGoing: () => void setGoing(event, !going),
    price,
    onGetTicket: ticketUrl ? (goesDirect ? goToTicketera : () => setIsTicketsOpen(true)) : null,
    opensSheet: !goesDirect,
  };

  const section = "px-5 md:px-0 mt-10";

  return (
    <div className="event-detail relative isolate min-h-screen bg-bg text-ink pb-[calc(var(--event-bar-bottom)+68px+2rem)] lg:pb-20">
      <SwipeBack onBack={goBack} />
      {!flyerFailed && <EventFlyerGlow src={banner} className="lg:hidden" />}

      {/* Volver y Compartir quedan arriba; al scrollear aparece el header compacto. */}
      <EventDetailHeader
        title={event.title}
        subtitle={[dayLabel, place].filter(Boolean).join(" · ")}
        flyer={flyerFailed ? null : banner}
        titleRef={titleRef}
        onBack={goBack}
        onShare={handleShare}
      />

      {/* Escritorio: volver y compartir en una barra propia (en mobile flotan sobre el póster). */}
      <div data-dsk className="hidden lg:flex items-center justify-between gap-3 pb-6">
        <span className="glass rounded-full"><button
          type="button"
          onClick={goBack}
          className="relative h-11 px-4 rounded-full text-sm font-semibold flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ChevronLeft className="size-[18px]" aria-hidden="true" />
          Volver
        </button></span>
        <span className="glass rounded-full"><button
          type="button"
          onClick={handleShare}
          className="relative h-11 px-4 rounded-full text-sm font-semibold flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <Share className="size-[18px]" aria-hidden="true" />
          Compartir
        </button></span>
      </div>

      <div className="w-full max-w-3xl mx-auto md:px-8 md:pt-6 lg:max-w-none lg:px-0 lg:pt-0 lg:grid lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:gap-x-12 lg:items-start">
        {/* Escritorio: póster completo y barra de entradas fijos en el lateral izquierdo. */}
        <aside data-dsk className="hidden lg:flex flex-col gap-4 col-start-1 row-start-1 row-end-[2] self-start sticky top-28">
          <EventFlyerCard src={banner} title={event.title} ratio={flyer.ratio} failed={flyerFailed} onError={() => setBannerFailed(true)} />
          <EventTicketBar {...bar} />
        </aside>

        {/* Póster: entero, sin nada encima */}
        <EventFlyerHero
          src={banner}
          title={event.title}
          ratio={flyer.ratio}
          failed={flyerFailed}
          onError={() => setBannerFailed(true)}
          className="lg:hidden"
        />

        <div className="min-w-0 lg:col-start-2 lg:row-start-1">
          {/* Portada */}
          <div className="px-5 pt-[30px] md:px-0 lg:pt-0">
            {event.testOnly && (
              <span className="mb-3 inline-flex items-center gap-1.5 text-[13px] font-medium text-accent">
                <FlaskConical className="size-3.5" aria-hidden="true" />
                Evento de prueba
              </span>
            )}
            <h1 ref={titleRef} className="m-0 font-display text-[28px] leading-[1.05] [overflow-wrap:anywhere] lg:text-[44px]">{event.title}</h1>
            <p className="m-0 mt-2 text-[15px] leading-snug tabular-nums text-[#8E8E93]">{dateLine}</p>

            <div className="mt-5 flex min-w-0 flex-wrap gap-x-1.5 gap-y-3">
              <span className="glass rounded-full">
                <button
                  type="button"
                  aria-haspopup={isLoggedIn ? "dialog" : undefined}
                  onClick={() => (isLoggedIn ? setIsCrewOpen(true) : router.push(loginHref()))}
                  className={glassPillInner}
                >
                  <Users className="size-[14px] shrink-0 text-accent" aria-hidden="true" />
                  Con mi crew
                </button>
              </span>
              {place && (
                <span className="glass min-w-0 max-w-full rounded-full">
                  <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer" aria-label={`${place}, abrir en Maps`} className={glassPillInner}>
                    <MapPin className="size-[14px] shrink-0" aria-hidden="true" />
                    <span className="truncate">{place}</span>
                  </a>
                </span>
              )}
            </div>

            {(event.goingCount > 0 || (user?.username && reviewLink)) && (
              <div className="mt-[18px] flex min-h-5 items-center justify-between gap-4">
                <EventSocialLine event={event} isPreview={isPreview} onOpen={() => setIsAttendeesOpen(true)} />
                {user?.username && reviewLink && (
                  <Link
                    href={badgeReviewHref(user.username, event.id)}
                    className="-my-3 inline-flex h-11 shrink-0 items-center rounded text-[13px] font-semibold text-accent focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {reviewLink === "view" ? "Ver tu reseña" : "Dejar reseña"}
                  </Link>
                )}
              </div>
            )}
          </div>

          <EventLineup event={event} isLoading={isPreview} className="mt-6" />

          <EventLiveRankingCard eventId={event.id} eventTitle={event.title} eventLocation={event.location} className={section} />

          {/* Lo primero, los datos para ir: cuándo, dónde, cómo se entra. */}
          <section aria-labelledby="event-info" className={section}>
            <h2 id="event-info" className="sr-only">Cuándo y dónde</h2>
            {hasValidDate && startHour ? (
              <EventWhen
                day={eventDayParts(eventDate)}
                start={startHour}
                end={endHour}
                label={`${eventLongDateLabel(eventDate)}. Puertas ${doors}.`}
              />
            ) : (
              <p className="m-0 font-display text-[28px] leading-[1.05]">{event.date}</p>
            )}
            {place && (
              <a
                href={googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${place}, cómo llegar`}
                className="mt-6 block rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
              >
                <span className="block font-display text-[28px] leading-[1.05] [overflow-wrap:anywhere]">{placeName}</span>
                {placeAddress && <span className="mt-1.5 block text-[15px] leading-snug text-[#AEAEB2]">{placeAddress}</span>}
                <span className="flex min-h-11 items-center gap-1 text-[15px] font-semibold text-accent">
                  Cómo llegar
                  <ArrowUpRight className="size-4" strokeWidth={2.2} aria-hidden="true" />
                </span>
              </a>
            )}
            <p className="m-0 mt-1 text-[14px] leading-snug text-[#8E8E93]">
              {[event.genre, startHour ? "El horario puede cambiar" : null].filter(Boolean).join(" · ")}
            </p>
          </section>

          <EventTicketsBoard
            onGetTicket={bar.onGetTicket}
            opensSheet={bar.opensSheet}
            tiers={ticketTiers ?? []}
            price={price}
            entry={entry}
            className={section}
          />
          <EventEntryRules className="mt-5 px-5 md:px-0" />

          {isPreview ? (
            <SectionSkeleton rowHeight={60} className={section} />
          ) : (
            <EventRRPPsSection
              eventId={event.id}
              rrpps={rrpps}
              ticketUrl={event.ticketUrl}
              signupHref={signupHref}
              onOpen={openRrpp}
              className={section}
            />
          )}

          {/* Los eventos importados a veces traen un punto o nada: sin descripción no hay sección. */}
          {description.length > 2 && (
            <section aria-labelledby="event-concept" className={section}>
              <SectionLabel id="event-concept">Sobre el evento</SectionLabel>
              <p className="m-0 mt-3 whitespace-pre-line text-[15px] leading-relaxed text-[#AEAEB2] [overflow-wrap:anywhere]">{description}</p>
            </section>
          )}

          {/* Crews temporales: resumen con carrusel; la lista completa está en /events/[id]/crews. */}
          {tempCrewEvent && tempCrews.status === "ready" ? (
            <EventTempCrewsSection
              event={tempCrewEvent}
              crews={tempCrews.crews}
              total={tempCrews.total}
              viewerCrewId={tempCrews.viewerCrewId}
              onChanged={() => void tempCrews.reload()}
              className={section}
            />
          ) : (
            (isPreview || tempCrews.showPlaceholder) && <EventTempCrewsSkeleton className={section} />
          )}

          {/* Afters: vienen en el mismo detalle del evento (event.afters), sin otro request. */}
          {event.afters ? (
            <EventAftersSection event={event} afters={event.afters} className={section} />
          ) : (
            isPreview && <SectionSkeleton className={section} />
          )}

          {/* Muro */}
          <div className={section}>
            <CommentSection targetId={event.id} title="Muro y comunidad" accentTitle className="lg:mx-0" />
          </div>
        </div>
      </div>

      <FloatingTicketBar {...bar} />

      <EventTicketsSheet
        open={isTicketsOpen}
        onClose={() => setIsTicketsOpen(false)}
        eventId={event.id}
        title={event.title}
        subtitle={[dateLine, place].filter(Boolean).join(" · ")}
        flyer={flyerFailed ? null : banner}
        tiers={ticketTiers}
        rrpps={rrpps}
        ticketUrl={event.ticketUrl}
        signupHref={signupHref}
        onGoToTicketera={goToTicketera}
        onOpenRrpp={openRrpp}
      />
      <RrppSheet eventId={event.id} open={isRrppOpen} rrpp={selectedRrpp} ticketUrl={event.ticketUrl} onClose={() => setIsRrppOpen(false)} />
      <GoWithCrewSheet event={event} open={isCrewOpen} onClose={() => setIsCrewOpen(false)} setGoing={setGoing} />

      <FollowedAttendeesModal
        eventId={event.id}
        isOpen={isAttendeesOpen}
        onClose={() => setIsAttendeesOpen(false)}
        totalGoingCount={event.goingCount}
      />

      {rrppAlias && (
        <RrppShareSheet
          open={showRrppShare}
          onClose={() => setShowRrppShare(false)}
          title="Compartir evento"
          link={rrppLink(eventPath(event), rrppAlias, window.location.origin)}
          caption={shareCaption("event", event.title, rrppLink(eventPath(event), rrppAlias, window.location.origin))}
          createImage={(format) =>
            createEventShareCard(
              { title: event.title, date: event.date, location: event.location, imageUrl: event.cinematicBannerUrl?.trim() || null },
              rrppAlias,
              rrppLink(eventPath(event), rrppAlias, window.location.origin),
              format,
            )
          }
        />
      )}
    </div>
  );
}
