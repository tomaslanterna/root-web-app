 "use client";

 import { TabScreen } from "@/components/TabScreen";
import { loadScreenData } from "@/lib/screenData";
import { type CSSProperties, FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
 import { useRouter } from "next/navigation";
 import {
   ArrowRight,
   Calendar,
   Check,
   ChevronDown,
   Film,
   Filter,
   Flame,
   Loader2,
   Lock,
   MapPin,
   MessageSquare,
   Moon,
   Music,
   Plus,
   RefreshCw,
   Search,
   Tag,
   X,
 } from "lucide-react";
 import { Button } from "@/components/ui/Button";
 import { RootLoader } from "@/components/ui/RootLoader";
 import { RootLogo } from "@/components/ui/RootLogo";
 import { SearchButton } from "@/components/ui/SearchButton";
 import { GlassSheet } from "@/components/ui/GlassSheet";
 import { useFeaturedEvents } from "@/hooks/useFeaturedEvents";
 import { useEventCountry } from "@/hooks/useEventCountry";
 import { knownEventZones, useEventZones } from "@/hooks/useEventZones";
 import { forgetEventsLink } from "@/hooks/useEventsLink";
 import { EVENT_COUNTRIES, setLinkCountry, type EventCountry } from "@/lib/eventCountry";
 import { localDay, parseEventsLink, pathForFilters, temporalRange, type LinkedFilters, type TemporalPreset } from "@/lib/eventsLink";
 import { loginHref } from "@/lib/loginDestination";
 import { PullToRefresh } from "@/components/ui/PullToRefresh";
 import { LiveEventBanner } from "@/components/LiveEventBanner";
 import { EventsLinkSync } from "@/components/events/EventsLinkSync";
 import { EventCalendarView } from "@/components/events/EventCalendarView";
 import { useMutation } from "@/hooks/useMutation";
 import { useAuth } from "@/context/AuthContext";
 import { eventsApi } from "@/services/events";
 import { cn } from "@/lib/utils";
 import { useEventsInbox } from "@/context/FeedInboxContext";
 import type { Event, EventFilters, EventListResponse } from "@/types/events";
 import { useAftersList } from "@/hooks/useAfters";
 import { useRequireKyc } from "@/hooks/useRequireKyc";
 import { AftersFilterResults } from "@/components/afters/AftersFeed";
 import { FeaturedRail, FEATURED_CARD } from "@/components/events/home/FeaturedRail";
 import { OrganizerCta, OrganizerSheet } from "@/components/events/home/OrganizerCta";
 import { DayHeader, ViewSwitch } from "@/components/events/home/ViewSwitch";
 import { EventAgendaRow, EventPosterCard, posterSrc } from "@/components/events/home/EventHomeCards";
 import { HeaderGlow } from "@/components/events/home/HeaderGlow";
 import { EventContextMenu } from "@/components/events/home/EventContextMenu";
 import { useEventsView } from "@/hooks/useEventsView";
 import { useEventRsvp, type RsvpPatch } from "@/hooks/useEventRsvp";
 import { groupEventsByDay, type EventsView } from "@/lib/eventDays";
 import { haptic } from "@/lib/haptics";

 const pageSize = 10;
 const emptyFilters: EventFilters = {
   genre: "all",
   location: "",
   priceType: "all",
   minPrice: "",
   maxPrice: "",
   startDate: "",
   endDate: "",
 };

 const genreOptions = [
   { id: "all", label: "Todas las categorías" },
   { id: "Electrónica", label: "Electrónica" },
   { id: "Otros", label: "Otros" },
 ];

 /** Afiches: 2 columnas de 169px en un iPhone (12px entre columnas, ~22px entre filas); más columnas en pantallas anchas. */
 const POSTER_LAYOUT = "grid grid-cols-2 gap-x-3 gap-y-[22px] md:grid-cols-3 md:gap-x-5 lg:grid-cols-4 xl:grid-cols-5";
 /** Agenda: una columna en el celular; en escritorio, filas en 2 o 3 columnas. */
 /**
 * Los días que están lejos de la pantalla no se dibujan ni se miden (`content-visibility: auto`): el bloque de
 * arriba cambia de alto con el scroll y, sin esto, cada cuadro recalculaba la lista entera. El alto estimado es
 * el de un celular (2 afiches o 1 fila por línea); el navegador recuerda el real una vez que lo dibujó. El primer
 * día se dibuja siempre.
 */
function dayGroupStyle(viewMode: string, count: number, index: number): CSSProperties | undefined {
  if (index === 0) return undefined;
  const estimate = 44 + (viewMode === "list" ? count * 84 : Math.ceil(count / 2) * 280);
  return { contentVisibility: "auto", containIntrinsicSize: `auto ${estimate}px` };
}

/** Botón de 42×38 de la cápsula del header (área táctil de 44px de alto). */
const HEADER_ACTION =
  "relative size-auto w-[42px] h-[38px] rounded-[19px] bg-transparent border-0 text-accent hover:bg-white/10 before:absolute before:inset-x-0 before:-inset-y-[3px] before:content-['']";

const AGENDA_LAYOUT = "flex flex-col gap-2 md:grid md:grid-cols-2 md:gap-3 xl:grid-cols-3";

/** Hoja de filtros (GlassSheet): opciones agrupadas como en Ajustes de iOS, lo elegido en lima y botones en píldora. */
const FILTER_GROUP =
  "flex flex-col overflow-hidden rounded-2xl bg-white/[0.06] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.1)] divide-y divide-white/[0.08]";
const FILTER_ROW =
  "flex w-full min-h-[60px] items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-white/[0.04] active:bg-white/[0.08] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
const FILTER_PRIMARY =
  "h-[50px] w-full inline-flex items-center justify-center gap-2 rounded-full bg-accent px-5 text-[16px] font-semibold text-[#0A0A0D] hover:bg-accent-hover active:scale-[0.98] transition-transform motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const FILTER_SECONDARY =
  "h-[50px] w-full inline-flex items-center justify-center gap-2 rounded-full bg-white/[0.06] text-[16px] font-semibold text-[#F5F5F7] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.14)] hover:bg-white/[0.1] active:scale-[0.98] transition-[transform,background-color] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

 /** Lo que achican las tarjetas destacadas al pasar a miniatura (282 → 52 de alto). */
 const FEATURED_SHRINK = FEATURED_CARD.height - FEATURED_CARD.thumb;

 /**
  * Primera página del listado sin filtros, por usuario y país. Al volver del detalle de un evento la pantalla se monta de
  * nuevo: con esto se ve al instante lo que ya se tenía y se actualiza por detrás, en vez de repetir los skeletons.
  */
 let eventsSnapshot: { userId: string; country: EventCountry; events: Event[]; hasMore: boolean } | null = null;
 /** La lista que llegó es igual a la que ya está en pantalla (mismos eventos con los mismos datos). */
const sameEvents = (current: Event[], next: Event[]) =>
  current.length === next.length && JSON.stringify(current) === JSON.stringify(next);
/**
 * La pantalla tal como se dejó, con filtros, búsqueda y todo lo cargado. Next guarda 3 pantallas: con más pestañas, al
 * volver a Eventos se arma de nuevo y arranca de acá (Mathi, 23/12). Es una sola: al cambiar de país se pisa y la
 * pantalla empieza de cero.
 */
interface KeptEventsScreen {
  userId: string;
  country: EventCountry | null;
  events: Event[];
  hasMore: boolean;
  draftFilters: EventFilters;
  appliedFilters: EventFilters;
  temporalPreset: TemporalPreset;
  searchQuery: string;
  debouncedQuery: string;
  showGoingOnly: boolean;
  showAfters: boolean;
  sortBy: "date" | "popular";
  cityQuery: string;
}
let keptScreen: KeptEventsScreen | null = null;

const snapshotFor = (userId: string | undefined, country: EventCountry | null) =>
   eventsSnapshot && eventsSnapshot.userId === (userId ?? "") && eventsSnapshot.country === country
     ? eventsSnapshot
     : null;

 /**
  * Scroll del listado al abrir el detalle de un evento. Al volver, la pantalla suele seguir viva (cacheComponents la
  * guarda con <Activity>, con sus filtros y su lista) y el scroll se repone al mostrarse de nuevo. Si Next la descartó
  * y se vuelve a montar, solo se repone con el listado sin filtros (`unfiltered`), que es lo que guarda el snapshot.
  */
 let pendingScroll: { y: number; unfiltered: boolean } | null = null;

 interface LoadVariables {
   filters: EventFilters;
   offset: number;
   append: boolean;
   query?: string;
   limit?: number;
 }

 function localDayToISO(value: string, endOfDay: boolean): string {
   const [year, month, day] = value.split("-").map(Number);
   const date = new Date(
     year,
     month - 1,
     day,
     endOfDay ? 23 : 0,
     endOfDay ? 59 : 0,
     endOfDay ? 59 : 0,
     endOfDay ? 999 : 0,
   );
   return date.toISOString();
 }

 function toQueryParams(
   filters: EventFilters,
   offset: number,
   query?: string,
   limit: number = pageSize,
   country: EventCountry | null = null,
   zones: readonly string[] = [],
 ) {
   const params: Record<string, string | number | boolean> = { limit, offset };
   if (country) params.country = country;
   if (filters.genre !== "all") params.genre = filters.genre;
   const location = filters.location.trim();
   if (location) {
     // Una zona de la lista se pide exacta; lo escrito a mano es búsqueda de texto.
     const zone = zones.find((name) => name.toLowerCase() === location.toLowerCase());
     if (zone) params.zone = zone;
     else params.location = location;
   }
   if (filters.priceType === "free") params.isFree = true;
   if (filters.priceType === "paid") params.isFree = false;
   if (filters.minPrice) params.minPrice = filters.minPrice;
   if (filters.maxPrice) params.maxPrice = filters.maxPrice;
   if (filters.startDate) params.startDate = localDayToISO(filters.startDate, false);
   if (filters.endDate) params.endDate = localDayToISO(filters.endDate, true);
   if (query && query.trim()) params.query = query.trim();
   return params;
 }

 /** Qué se pidió: si cambian los filtros con un pedido en camino, esa respuesta ya no sirve. */
 const loadKey = ({ filters, query }: LoadVariables) => JSON.stringify([filters, query ?? ""]);

 /** Al cambiar de país la pantalla arranca de cero: otros eventos, otras zonas y sin los filtros que había. */
 export default function EventsPage() {
   const { country } = useEventCountry();
   const [shown, setShown] = useState({ country, switches: 0 });
   if (country !== shown.country) {
     // Pasar de "todavía no se sabe" al país no es un cambio: no se vuelve a montar.
     setShown({ country, switches: shown.switches + (shown.country && country ? 1 : 0) });
   }
   return (
     <TabScreen tab="/events">
       <EventsScreen key={shown.switches} country={country} />
     </TabScreen>
   );
 }

 function EventsScreen({ country }: { country: EventCountry | null }) {
   const router = useRouter();
   const { user, isLoading: isLoadingSession } = useAuth();
   const { linkCountry } = useEventCountry();
   const inbox = useEventsInbox();
   const [kept] = useState(() =>
     keptScreen && keptScreen.userId === (user?.id ?? "") && keptScreen.country === country ? keptScreen : null,
   );
   const [events, setEvents] = useState<Event[]>(() => kept?.events ?? snapshotFor(user?.id, country)?.events ?? []);
   const [draftFilters, setDraftFilters] = useState<EventFilters>(kept?.draftFilters ?? { ...emptyFilters });
   const [appliedFilters, setAppliedFilters] = useState<EventFilters>(kept?.appliedFilters ?? { ...emptyFilters });
   const [temporalPreset, setTemporalPreset] = useState<TemporalPreset>(kept?.temporalPreset ?? "all");
   const [searchQuery, setSearchQuery] = useState(kept?.searchQuery ?? "");
   const [debouncedQuery, setDebouncedQuery] = useState(kept?.debouncedQuery ?? "");
   const [hasMore, setHasMore] = useState(() => kept?.hasMore ?? snapshotFor(user?.id, country)?.hasMore ?? false);
   const [hasLoaded, setHasLoaded] = useState(() => !!kept || !!snapshotFor(user?.id, country));
   const [showFilters, setShowFilters] = useState(false);
   const [viewMode, setViewMode] = useEventsView();
   const [showGoingOnly, setShowGoingOnly] = useState(kept?.showGoingOnly ?? false);
   // Filtro Afters: muestra solo afters (agrupados por noche), nunca mezclados con la grilla de eventos.
   const [showAfters, setShowAfters] = useState(kept?.showAfters ?? false);
   // Vista Mes: arriba van solo el header y los filtros, sin destacados ni tarjeta de organizadores.
   const isMonthView = viewMode === "calendar" && !showAfters;
   // Tarjeta "¿Organizás un evento?": no se muestra en afters, en la Vista Mes ni mientras hay una búsqueda.
   const showSubmitBanner = !showAfters && !isMonthView && !debouncedQuery;
   const [organizersOpen, setOrganizersOpen] = useState(false);
   const openOrganizers = () => setOrganizersOpen(true);
   const [sortBy, setSortBy] = useState<"date" | "popular">(kept?.sortBy ?? "date");
   const [isWhenOpen, setIsWhenOpen] = useState(false);
   const [isGenreOpen, setIsGenreOpen] = useState(false);
   const [activeSheetType, setActiveSheetType] = useState<"when" | "location">("when");
   const [cityQuery, setCityQuery] = useState(kept?.cityQuery ?? "");
   const [isDatesOpen, setIsDatesOpen] = useState(false);
   const filtersContainerRef = useRef<HTMLDivElement>(null);
   const bottomSheetRef = useRef<HTMLDivElement>(null);
  // Desde md los filtros abren los menús flotantes del header; la hoja es solo para el celular.
  const [isWideScreen, setIsWideScreen] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setIsWideScreen(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const closeFilterSheet = useCallback(() => {
    setIsWhenOpen(false);
    setIsGenreOpen(false);
    setIsDatesOpen(false);
  }, []);
   const sentinelRef = useRef<HTMLDivElement>(null);
   const headerRef = useRef<HTMLElement>(null);
   const stickyBarRef = useRef<HTMLDivElement>(null);
   const featuredTitleRef = useRef<HTMLDivElement>(null);
    const collapseAnchorRef = useRef<HTMLDivElement>(null);
   const collapseSpacerRef = useRef<HTMLDivElement>(null);
   const submitBannerRef = useRef<HTMLDivElement>(null);
   const submitBannerInnerRef = useRef<HTMLDivElement>(null);
   const liveBannerRef = useRef<HTMLDivElement>(null);
   const lastFetchedQueryRef = useRef(kept?.debouncedQuery ?? "");
   const lastLoadRef = useRef("");
   // Zonas con eventos en este país: se piden recién al abrir un filtro que las usa.
   const zones = useEventZones(country, isGenreOpen || showFilters);
   const { featuredEvents, isLoading: isLoadingFeatured, refresh: refreshFeatured } = useFeaturedEvents();

   // Bloque fijo bajo el header que se achica con el scroll, atado al scroll (no por tiempo). Con un solo avance `p`
   // (0 arriba, 1 colapsado) se pliegan a la vez el título "Destacados", las tarjetas (224×282 → 52×52) y la tarjeta de
   // organizadores. Cada parte pierde alto en línea recta con `p`, así que el bloque pierde exactamente lo que se
   // scrolleó: el espaciador lo devuelve y la lista no salta.
   const showFeaturedRail = (featuredEvents.length > 0 || isLoadingFeatured) && !showAfters && !isMonthView;
   useEffect(() => {
     let frame = 0;
     let titleRange = 0;
     let cardRange = 0;
     let bannerRange = 0;
     let range = 0;
     let lastCollapse = -1;
     let lastTop = -1;
     const measure = () => {
       titleRange = featuredTitleRef.current?.scrollHeight ?? 0;
       cardRange = featuredTitleRef.current ? FEATURED_SHRINK : 0;
       bannerRange = submitBannerInnerRef.current?.offsetHeight ?? 0;
       range = titleRange + cardRange + bannerRange;
       lastCollapse = -1;
     };
     const update = () => {
       frame = 0;
       const bar = stickyBarRef.current;
       const anchor = collapseAnchorRef.current;
       const spacer = collapseSpacerRef.current;
       const header = headerRef.current;
       if (!bar || !anchor || !spacer || !header) return;
       const headerBottom = header.getBoundingClientRect().bottom;
       const anchorTop = anchor.getBoundingClientRect().top;
       // Con la fiesta del día arriba, el bloque arranca más abajo que el header: su parte del reflejo se corre igual.
       const top = Math.round(Math.max(headerBottom, anchorTop));
       if (top !== lastTop) {
         lastTop = top;
         bar.style.setProperty("--glow-top", `${-top}px`);
       }
       const passed = headerBottom - anchorTop;
       const collapse = Math.min(range, Math.max(0, passed));
       if (collapse === lastCollapse) return;
       lastCollapse = collapse;
       const p = range > 0 ? collapse / range : 0;
       bar.style.setProperty("--p", String(p));
       spacer.style.height = `${collapse}px`;
       const title = featuredTitleRef.current;
       if (title) {
         title.style.height = `${titleRange * (1 - p)}px`;
         title.style.opacity = String(Math.max(0, 1 - p * 3));
       }
       const banner = submitBannerRef.current;
       if (banner) {
         banner.style.height = bannerRange > 0 ? `${bannerRange * (1 - p)}px` : "";
         banner.style.opacity = String(Math.max(0, 1 - p * 2.5));
         banner.style.visibility = p >= 1 ? "hidden" : "";
       }
     };
     const schedule = () => {
       if (!frame) frame = requestAnimationFrame(update);
     };
     const remeasure = () => {
       // Medir con todo desplegado y volver a aplicar el avance actual.
       const title = featuredTitleRef.current;
       const banner = submitBannerRef.current;
       if (title) title.style.height = "";
       if (banner) banner.style.height = "";
       measure();
       update();
     };
     // Al volver a esta pestaña el efecto corre de nuevo con el bloque a medio plegar. No se despliega para medir (los
     // altos salen igual plegado): el navegador lo tomaba como contenido nuevo arriba y corría la lista hasta 120px.
     measure();
     update();
     window.addEventListener("scroll", schedule, { passive: true });
     window.addEventListener("resize", remeasure);
     // La fiesta del día aparece cuando responde el backend, sin scroll de por medio.
     const observer = new ResizeObserver(schedule);
     if (liveBannerRef.current) observer.observe(liveBannerRef.current);
     if (headerRef.current) observer.observe(headerRef.current);
     return () => {
       observer.disconnect();
       window.removeEventListener("scroll", schedule);
       window.removeEventListener("resize", remeasure);
       if (frame) cancelAnimationFrame(frame);
     };
     // Afters oculta destacados y organizadores, y una búsqueda oculta la tarjeta: se vuelve a medir para que el
     // espaciador no deje un hueco.
   }, [showFeaturedRail, showSubmitBanner]);

   const [headerHeight, setHeaderHeight] = useState<number>(0);

   useEffect(() => {
     const updateHeaderHeight = () => {
       if (headerRef.current) {
         setHeaderHeight(headerRef.current.offsetHeight);
       }
     };
     updateHeaderHeight();
     const observer = new ResizeObserver(updateHeaderHeight);
     if (headerRef.current) observer.observe(headerRef.current);
     return () => observer.disconnect();
   }, []);

   // Afiche del primer destacado, difuminado detrás del header (también en la Vista Mes y en afters).
   const glowSrc = featuredEvents[0] ? posterSrc(featuredEvents[0]) : null;
   // Lo que queda fijo arriba: header y filtros.
   const stickyHeight = useCallback(
     () => (headerRef.current?.offsetHeight ?? 0) + (stickyBarRef.current?.offsetHeight ?? 0),
     [],
   );
   const changeView = (next: EventsView) => {
     // La Vista Mes no tiene destacados: al entrar o salir cambia todo lo de arriba, así que se empieza del tope.
     if ((next === "calendar") !== (viewMode === "calendar")) window.scrollTo({ top: 0, behavior: "instant" });
     setViewMode(next);
   };

   const openInbox = inbox?.open ?? (() => router.push("/chat?from=events"));
   // Los mensajes se abren solo con el botón: deslizar hacia el costado cambia de pestaña (TabSwipe).

   useEffect(() => {
     const handleClickOutside = (event: MouseEvent) => {
       const target = event.target as Node;
       if (
         filtersContainerRef.current &&
         !filtersContainerRef.current.contains(target) &&
         (!bottomSheetRef.current || !bottomSheetRef.current.contains(target))
       ) {
         setIsWhenOpen(false);
         setIsGenreOpen(false);
         setIsDatesOpen(false);
       }
     };
     const handleKeyDown = (event: KeyboardEvent) => {
       if (event.key === "Escape") {
         setIsWhenOpen(false);
         setIsGenreOpen(false);
         setIsDatesOpen(false);
       }
     };
     if (isWhenOpen || isGenreOpen || isDatesOpen) {
       document.addEventListener("click", handleClickOutside);
       document.addEventListener("keydown", handleKeyDown);
     }
     return () => {
       document.removeEventListener("click", handleClickOutside);
       document.removeEventListener("keydown", handleKeyDown);
     };
   }, [isWhenOpen, isGenreOpen, isDatesOpen]);

   const {
     mutate: fetchEvents,
     isLoading: isLoadingEvents,
     error: eventsError,
   } = useMutation<EventListResponse, LoadVariables>(
     async (variables) => {
       const { filters, offset, query, limit } = variables;
       lastLoadRef.current = loadKey(variables);
       const params = toQueryParams(filters, offset, query, limit, country, knownEventZones(country));
       return loadScreenData(`events-request:${user?.id ?? ""}:${JSON.stringify(params)}`, () => eventsApi.getEvents(params));
     },
     {
       onSuccess: (response, variables) => {
         if (loadKey(variables) !== lastLoadRef.current) return;
         setEvents((current) => {
           // Al volver a la pestaña se vuelve a pedir la lista (con cacheComponents los efectos corren de nuevo). Si no
          // cambió nada se deja la misma: con un arreglo nuevo se redibujaba la lista entera justo al llegar y el
          // scroll se trababa.
          if (!variables.append) return sameEvents(current, response.data) ? current : response.data;
           const existingIds = new Set(current.map((ev) => ev.id));
           const uniqueNew = response.data.filter((ev) => !existingIds.has(ev.id));
           return [...current, ...uniqueNew];
         });
         const more = response.data.length > 0 && response.meta.hasMore;
         setHasMore(more);
         setHasLoaded(true);
         if (!variables.append && variables.offset === 0 && !variables.query && JSON.stringify(variables.filters) === JSON.stringify(emptyFilters)) {
           if (country) eventsSnapshot = { userId: user?.id ?? "", country, events: response.data, hasMore: more };
         }
       },
       onError: () => setHasLoaded(true),
     },
   );

   // Lo que hay en pantalla, para refrescarlo igual al volver a mostrarse (va antes del efecto que lo usa).
   const listRef = useRef({ filters: emptyFilters, query: "", count: 0 });
   useLayoutEffect(() => {
     listRef.current = { filters: appliedFilters, query: debouncedQuery, count: events.length };
     if (hasLoaded) {
       keptScreen = {
         userId: user?.id ?? "", country, events, hasMore, draftFilters, appliedFilters, temporalPreset,
         searchQuery, debouncedQuery, showGoingOnly, showAfters, sortBy, cityQuery,
       };
     }
   });

   useEffect(() => {
     // La primera vez que se abre la app espera a saber el país.
     if (!country) return;
     // Con filtros en la URL el primer pedido lo hace EventsLinkSync.
     if (parseEventsLink(window.location.search, new Date())) return;
     // También corre al volver a mostrarse la pantalla guardada (<Activity>, por ejemplo al volver de un evento):
     // ahí se refresca con los filtros y la búsqueda que siguen puestos, no con el listado sin filtros.
     const { filters, query, count } = listRef.current;
     // Se refresca la misma cantidad que ya se tenía: si no, la lista se acortaría y perdería el scroll.
     const cached = count || (snapshotFor(user?.id, country)?.events.length ?? 0);
     const limit = cached > pageSize ? Math.min(cached, 100) : undefined;
     void fetchEvents({ filters, offset: 0, append: false, query: query || undefined, limit }).catch(() => undefined);
     // Solo al montar y al volver a mostrarse.
     // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [fetchEvents, country]);

   // El snapshot guarda todas las páginas cargadas del listado sin filtros, no solo la primera.
   useEffect(() => {
     if (!country || !hasLoaded || debouncedQuery || JSON.stringify(appliedFilters) !== JSON.stringify(emptyFilters)) return;
     eventsSnapshot = { userId: user?.id ?? "", country, events, hasMore };
   }, [events, hasMore, hasLoaded, appliedFilters, debouncedQuery, user?.id, country]);

   // Al volver del detalle: espera a que la lista tenga altura suficiente (Next sube al tope después de navegar).
   // Corre al montar y cada vez que la pantalla guardada vuelve a mostrarse (<Activity> repite los efectos).
   const shownBefore = useRef(false);
   useLayoutEffect(() => {
     const revealed = shownBefore.current;
     shownBefore.current = true;
     const pending = pendingScroll;
     if (!pending) return;
     if (!revealed && !kept && !(pending.unfiltered && snapshotFor(user?.id, country))) {
       pendingScroll = null;
       return;
     }
     const target = pending.y;
     // La pantalla viva ya tiene su altura: se repone antes de pintar, sin ver el tope un cuadro.
     if (revealed && document.documentElement.scrollHeight - window.innerHeight >= target) {
       pendingScroll = null;
       window.scrollTo({ top: target, behavior: "instant" });
     }
     // pendingScroll se borra recién al aplicarlo: en desarrollo (Strict Mode) el efecto corre dos veces y la
     // limpieza de la primera cancela este frame. Igual se vuelve a aplicar unos cuadros después, por si Next o
     // el navegador suben al tope al terminar de navegar.
     let frame = 0;
     let tries = 0;
     const restore = () => {
       const reachable = document.documentElement.scrollHeight - window.innerHeight >= target;
       if (reachable || tries++ > 60) {
         pendingScroll = null;
         if (Math.abs(window.scrollY - target) > 1) window.scrollTo({ top: target, behavior: "instant" });
         return;
       }
       frame = requestAnimationFrame(restore);
     };
     frame = requestAnimationFrame(() => (frame = requestAnimationFrame(restore)));
     return () => cancelAnimationFrame(frame);
     // Al montar y al volver a mostrarse.
     // eslint-disable-next-line react-hooks/exhaustive-deps
   }, []);

   // Debounce búsqueda
   useEffect(() => {
     const timer = setTimeout(() => {
       setDebouncedQuery(searchQuery);
     }, 350);
     return () => clearTimeout(timer);
   }, [searchQuery]);

   // Buscar cuando el debouncedQuery cambia
   useEffect(() => {
     if (!hasLoaded || lastFetchedQueryRef.current === debouncedQuery) return;
     lastFetchedQueryRef.current = debouncedQuery;
     void fetchEvents({
       filters: appliedFilters,
       offset: 0,
       append: false,
       query: debouncedQuery,
     }).catch(() => undefined);
   }, [appliedFilters, debouncedQuery, fetchEvents, hasLoaded]);

   // Scroll infinito con IntersectionObserver
   useEffect(() => {
     if (!hasLoaded || !hasMore || isLoadingEvents) return;

     const observer = new IntersectionObserver(
       (entries) => {
         if (entries[0].isIntersecting) {
           void fetchEvents({
             filters: appliedFilters,
             offset: events.length,
             append: true,
             query: debouncedQuery,
           }).catch(() => undefined);
         }
       },
       { rootMargin: "300px" },
     );

     const el = sentinelRef.current;
     if (el) observer.observe(el);

     return () => {
       if (el) observer.unobserve(el);
     };
   }, [hasLoaded, hasMore, isLoadingEvents, events.length, appliedFilters, debouncedQuery, fetchEvents]);

   // Calendario y filtro "voy!" necesitan el set completo
   useEffect(() => {
     if ((viewMode !== "calendar" && !(showGoingOnly && user)) || !hasLoaded || !hasMore || isLoadingEvents) return;
     void fetchEvents({
       filters: appliedFilters,
       offset: events.length,
       append: true,
       query: debouncedQuery,
       limit: 50,
     }).catch(() => undefined);
   }, [viewMode, showGoingOnly, user, hasLoaded, hasMore, isLoadingEvents, events.length, appliedFilters, debouncedQuery, fetchEvents]);


   // Orden y filtrado en memoria
   const displayEvents = useMemo(() => {
     const visibleEvents = showGoingOnly ? events.filter((event) => event.userRsvp === "going") : events;
     if (sortBy === "popular") {
       return [...visibleEvents].sort((a, b) => (b.goingCount || 0) - (a.goingCount || 0));
     }
     return visibleEvents;
   }, [events, sortBy, showGoingOnly]);

   // Voy desde las tarjetas y el menú de mantener apretado.
   const patchEvent = useCallback((eventId: string, patch: RsvpPatch) => {
     setEvents((current) => current.map((item) => (item.id === eventId ? { ...item, ...patch } : item)));
   }, []);
   const { setGoing, isLoggedIn } = useEventRsvp(patchEvent);
   // Siempre la misma función para las tarjetas (están en React.memo): con una nueva en cada render se volvían a
  // dibujar todas al tocar "Voy" en una sola.
  const setGoingRef = useRef(setGoing);
  useEffect(() => {
    setGoingRef.current = setGoing;
  }, [setGoing]);
  const toggleGoing = useCallback((event: Event) => void setGoingRef.current(event, event.userRsvp !== "going"), []);
   const [menu, setMenu] = useState<{ id: string; anchor: DOMRect } | null>(null);
   const openMenu = useCallback((event: Event, anchor: DOMRect) => {
     haptic("light");
     setMenu({ id: event.id, anchor });
   }, []);
   const closeMenu = useCallback(() => setMenu(null), []);
   const menuEvent = menu ? events.find((item) => item.id === menu.id) ?? null : null;
   // Afters: solo la lista del filtro (la franja de afters de esta noche quedó fuera por ahora).
   // Ubicación NO los filtra: elige departamentos ("Montevideo") y la zona de un after es un barrio escrito a mano.
   const requireKyc = useRequireKyc();
   const aftersList = useAftersList(
     {
       from: appliedFilters.startDate ? localDayToISO(appliedFilters.startDate, false) : undefined,
       until: appliedFilters.endDate ? localDayToISO(appliedFilters.endDate, true) : undefined,
       limit: 50,
     },
     showAfters,
   );
   const visibleAfters = useMemo(
     () =>
       showGoingOnly
         ? aftersList.afters.filter((after) => after.viewerStatus === "host" || after.viewerStatus === "accepted" || after.viewerStatus === "going")
         : aftersList.afters,
     [aftersList.afters, showGoingOnly],
   );
   const openAftersFilter = () => {
     setShowAfters(true);
     setIsWhenOpen(false);
     setIsGenreOpen(false);
     setIsDatesOpen(false);
     window.scrollTo({ top: 0, behavior: "smooth" });
   };

   // Agrupación por día para Afiches y Agenda ("HOY Vie 11 dic"). "Más votados" no va por día: es un solo grupo.
   const dayGroups = useMemo(() => {
     if (sortBy === "popular") return [{ key: "popular", label: "Más convocados", detail: "", events: displayEvents }];
     return groupEventsByDay(displayEvents, new Date());
   }, [displayEvents, sortBy]);

   const handleRefresh = async () => {
     try {
       await Promise.all([
         fetchEvents({ filters: appliedFilters, offset: 0, append: false, query: debouncedQuery }),
         refreshFeatured(),
       ]);
     } catch (e) {
       console.error(e);
     }
   };

   const applyFilters = (event?: FormEvent) => {
     event?.preventDefault();
     setShowFilters(false);
     setAppliedFilters({ ...draftFilters });
     setTemporalPreset("all");
     void fetchEvents({ filters: draftFilters, offset: 0, append: false, query: debouncedQuery })
       .catch(() => undefined);
   };

   // Filtros que pueden venir en un link (src/lib/eventsLink.ts).
   const linkedFilters: LinkedFilters = {
     location: appliedFilters.location,
     startDate: appliedFilters.startDate,
     endDate: appliedFilters.endDate,
     going: showGoingOnly,
     afters: showAfters,
   };

   const applyLink = ({ location, startDate, endDate, going, afters }: LinkedFilters, preset: TemporalPreset) => {
     const next = { ...emptyFilters, location, startDate, endDate };
     setDraftFilters(next);
     setAppliedFilters(next);
     setTemporalPreset(preset);
     setCityQuery(location);
     setShowGoingOnly(going);
     setShowAfters(afters);
     setIsWhenOpen(false);
     setIsGenreOpen(false);
     setIsDatesOpen(false);
     void fetchEvents({ filters: next, offset: 0, append: false, query: debouncedQuery }).catch(() => undefined);
   };

   const leaveLinkCountry = () => {
     forgetEventsLink();
     setLinkCountry(null);
   };

   // "Voy" es de cada cuenta: sin sesión se pide ingresar y al volver siguen los mismos filtros.
   const needsLoginForGoing = showGoingOnly && !user && !isLoadingSession;
   // El primer día va arriba, junto al selector de vista.
   const listReady = hasLoaded && !(isLoadingEvents && events.length === 0) && !(eventsError && events.length === 0) && !needsLoginForGoing;
   const firstDay = viewMode !== "calendar" && listReady && dayGroups.length > 0 ? dayGroups[0] : null;
   const showMonth = isMonthView && listReady && displayEvents.length > 0;
   const viewSwitch = <ViewSwitch value={viewMode} onChange={changeView} />;
   const goToLogin = () => router.push(loginHref(pathForFilters(linkedFilters, temporalPreset, linkCountry)));

   const clearFilters = () => {
     const cleared = { ...emptyFilters };
     setDraftFilters(cleared);
     setAppliedFilters(cleared);
     setTemporalPreset("all");
     setSortBy("date");
     setShowGoingOnly(false);
     setShowAfters(false);
     setSearchQuery("");
     setIsWhenOpen(false);
     setIsGenreOpen(false);
     setIsDatesOpen(false);
     void fetchEvents({ filters: cleared, offset: 0, append: false, query: "" })
       .catch(() => undefined);
   };

   const selectTemporalPreset = (preset: TemporalPreset) => {
     setTemporalPreset(preset);
     const nextDraft = { ...draftFilters, ...temporalRange(preset, new Date()) };
     setDraftFilters(nextDraft);
     setAppliedFilters(nextDraft);
     void fetchEvents({ filters: nextDraft, offset: 0, append: false, query: debouncedQuery }).catch(() => undefined);
   };

   const handleSelectTemporal = (preset: TemporalPreset) => {
     selectTemporalPreset(preset);
     setIsWhenOpen(false);
   };

   const clearDateFilter = () => {
     setTemporalPreset("all");
     const next = { ...appliedFilters, startDate: "", endDate: "" };
     setDraftFilters(next);
     setAppliedFilters(next);
     setIsWhenOpen(false);
     setIsDatesOpen(false);
     void fetchEvents({ filters: next, offset: 0, append: false, query: debouncedQuery }).catch(() => undefined);
   };

   const applyCustomDates = () => {
     setTemporalPreset("all");
     const next = {
       ...appliedFilters,
       startDate: draftFilters.startDate,
       endDate: draftFilters.endDate,
     };
     setDraftFilters(next);
     setAppliedFilters(next);
     setIsDatesOpen(false);
     setIsWhenOpen(false);
     void fetchEvents({ filters: next, offset: 0, append: false, query: debouncedQuery }).catch(() => undefined);
   };

   const removeSingleFilter = (key: "genre" | "location" | "priceType" | "price" | "date") => {
     const nextDraft = { ...appliedFilters };
     if (key === "genre") nextDraft.genre = "all";
     if (key === "location") nextDraft.location = "";
     if (key === "priceType") nextDraft.priceType = "all";
     if (key === "price") {
       nextDraft.minPrice = "";
       nextDraft.maxPrice = "";
     }
     if (key === "date") {
       nextDraft.startDate = "";
       nextDraft.endDate = "";
       setTemporalPreset("all");
     }
     setDraftFilters(nextDraft);
     setAppliedFilters(nextDraft);
     void fetchEvents({ filters: nextDraft, offset: 0, append: false, query: debouncedQuery }).catch(() => undefined);
   };

   const isDateActive =
     temporalPreset !== "all" || !!appliedFilters.startDate || !!appliedFilters.endDate;

   const isCustomDateActive =
     temporalPreset === "all" && (!!appliedFilters.startDate || !!appliedFilters.endDate);

   const formatShortDate = (dateStr: string) => {
     const [year, month, day] = dateStr.split("-").map(Number);
     if (!year || !month || !day) return dateStr;
     return new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "short" })
       .format(new Date(year, month - 1, day))
       .replace(".", "");
   };

   const getDateLabel = () => {
     if (temporalPreset === "weekend") return "Este finde";
     if (temporalPreset === "week") return "Próximos 7 días";
     if (temporalPreset === "month") return "Este mes";
     if (isCustomDateActive) {
       if (appliedFilters.startDate && appliedFilters.endDate) {
         if (appliedFilters.startDate === appliedFilters.endDate) {
           const now = new Date();
           if (appliedFilters.startDate === localDay(now)) return "Hoy";
           now.setDate(now.getDate() + 1);
           if (appliedFilters.startDate === localDay(now)) return "Mañana";
           return formatShortDate(appliedFilters.startDate);
         }
         return `${formatShortDate(appliedFilters.startDate)} - ${formatShortDate(appliedFilters.endDate)}`;
       }
       if (appliedFilters.startDate) return `Desde ${formatShortDate(appliedFilters.startDate)}`;
       if (appliedFilters.endDate) return `Hasta ${formatShortDate(appliedFilters.endDate)}`;
     }
     return "¿Cuándo?";
   };

   const linkCountryInfo = EVENT_COUNTRIES.find(({ code }) => code === linkCountry);

   const isLocationActive = Boolean(appliedFilters.location.trim());


   const getLocationLabel = () => {
     if (isLocationActive) {
       return appliedFilters.location.trim();
     }
     return "Ubicación";
   };

   const applyLocationFilter = (cityValue: string) => {
     const typed = cityValue.trim();
     // Quien escribe "Maldonado" busca esos eventos, que se guardan como Punta del Este.
     const trimmed = typed.toLowerCase() === "maldonado" ? "Punta del Este" : typed;
     const next = { ...appliedFilters, location: trimmed };
     setDraftFilters(next);
     setAppliedFilters(next);
     setCityQuery(trimmed);
     setIsGenreOpen(false);
     void fetchEvents({ filters: next, offset: 0, append: false, query: debouncedQuery }).catch(
       () => undefined,
     );
   };

   const clearLocationFilter = () => {
     setCityQuery("");
     const next = { ...appliedFilters, location: "" };
     setDraftFilters(next);
     setAppliedFilters(next);
     setIsGenreOpen(false);
     void fetchEvents({ filters: next, offset: 0, append: false, query: debouncedQuery }).catch(
       () => undefined,
     );
   };

   const filteredCitySuggestions = useMemo(() => {
     const q = cityQuery.trim().toLowerCase();
     if (!q) return zones;
     return zones.filter((c) => c.toLowerCase().includes(q));
   }, [cityQuery, zones]);

   const activeFilters =
     (appliedFilters.genre !== "all" ? 1 : 0) +
     (appliedFilters.location ? 1 : 0) +
     (appliedFilters.priceType !== "all" ? 1 : 0) +
     (appliedFilters.minPrice || appliedFilters.maxPrice ? 1 : 0) +
     (appliedFilters.startDate || appliedFilters.endDate ? 1 : 0) +
     (sortBy === "popular" ? 1 : 0) +
     (showGoingOnly ? 1 : 0);

   const hasActiveChips =
     appliedFilters.priceType !== "all" ||
     !!appliedFilters.minPrice ||
     !!appliedFilters.maxPrice ||
     sortBy === "popular" ||
     showGoingOnly ||
     !!debouncedQuery;

   return (
     <div
       className="feed-swipe events-swipe hide-scrollbar flex min-h-screen flex-col bg-bg text-ink"
       onClickCapture={(event) => {
         const link = (event.target as Element).closest?.('a[href^="/events/"]');
         if (link) pendingScroll = { y: window.scrollY, unfiltered: !hasActiveChips && viewMode !== "calendar" };
       }}
     >
       <EventsLinkSync country={country} current={linkedFilters} onApply={applyLink} />
       {/* Header: marca, búsqueda y mensajes. Desde md (iPad) ya está la barra de arriba de BottomNav, que trae lo
           mismo: este se esconde para no mostrar dos logos y dos lupas. */}
       <header
         ref={headerRef}
         onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
         className="sticky top-0 z-40 w-full bg-bg border-b border-line md:-mt-24 md:h-24 md:border-b-0"
       >
         <HeaderGlow src={glowSrc} className="-z-10" />
         <div className="w-full max-w-7xl mx-auto px-4 md:px-6 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 flex items-center justify-between gap-3 md:hidden">
           <h1 className="m-0 shrink-0 flex">
             <RootLogo size={30} />
           </h1>

           {/* Buscar y mensajes en una sola cápsula de vidrio. El contenedor mide 44px para no cambiar el alto del header. */}
           <div className="h-11 flex items-center shrink-0">
             <div className="glass flex items-center h-10 px-[3px] rounded-[20px]">
               <SearchButton className={HEADER_ACTION} iconClassName="size-[19px]" />
               <button
                 type="button"
                 aria-label={user ? "Mensajes" : "Mensajes (iniciá sesión)"}
                 onClick={(event) => {
                   event.stopPropagation();
                   if (!user) {
                     router.push("/login");
                     return;
                   }
                   openInbox();
                 }}
                 className={cn("shrink-0 flex items-center justify-center focus-visible:outline-2 focus-visible:outline-accent transition-colors", HEADER_ACTION)}
               >
                 <MessageSquare className="size-[19px]" aria-hidden="true" />
               </button>
             </div>
           </div>
         </div>
       </header>

       {/* La parte del reflejo que queda detrás del contenido, debajo del header y los filtros. */}
       <div aria-hidden="true" data-viewport-fixed="" className="fixed inset-x-0 top-0 z-0 h-[300px] pointer-events-none md:hidden">
         <HeaderGlow src={glowSrc} />
       </div>

       <PullToRefresh onRefresh={handleRefresh}>
         <div className="space-y-7 px-5 md:px-6 pt-0 pb-28 w-full max-w-7xl mx-auto">
           {/* Slide-over Drawer lateral para Filtros Avanzados */}
           {showFilters && (
             <div className="fixed inset-0 z-50 flex justify-end">
               <div
                 className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity animate-fade-in"
                 onClick={() => setShowFilters(false)}
               />

               <div className="relative z-10 w-full max-w-md h-full bg-[#0B0D10] border-l border-white/10 shadow-2xl p-5 sm:p-6 flex flex-col justify-between overflow-y-auto animate-in slide-in-from-right duration-300">
                 <form onSubmit={applyFilters} className="flex flex-col h-full justify-between space-y-6">
                   <div className="space-y-4">
                     <div className="flex items-center justify-between border-b border-white/10 pb-4">
                       <span className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-[#D4FF00]">
                         <Filter className="h-4 w-4" /> Filtros avanzados
                       </span>
                       <button
                         type="button"
                         onClick={() => setShowFilters(false)}
                         className="rounded-full bg-white/5 p-1.5 text-neutral-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                       >
                         <X className="h-4 w-4" />
                       </button>
                     </div>

                     <fieldset className="space-y-1.5">
                       <legend className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         <Flame className="h-3 w-3 text-[#D4FF00]" /> Ordenar por
                       </legend>
                       <div className="flex rounded-2xl border border-white/10 bg-[#14171F] p-1">
                         <button
                           type="button"
                           onClick={() => setSortBy("date")}
                           className={cn(
                             "flex-1 rounded-xl py-1.5 text-xs font-extrabold transition-all cursor-pointer",
                             sortBy === "date"
                               ? "bg-[#D4FF00] text-neutral-950"
                               : "text-neutral-400 hover:text-white",
                           )}
                         >
                           Próximos
                         </button>
                         <button
                           type="button"
                           onClick={() => setSortBy("popular")}
                           className={cn(
                             "flex-1 rounded-xl py-1.5 text-xs font-extrabold transition-all cursor-pointer flex items-center justify-center gap-1.5",
                             sortBy === "popular"
                               ? "bg-[#D4FF00] text-neutral-950"
                               : "text-neutral-400 hover:text-white",
                           )}
                         >
                           <Flame
                             className={cn(
                               "h-3.5 w-3.5",
                               sortBy === "popular"
                                 ? "text-neutral-950 fill-neutral-950"
                                 : "text-[#D4FF00]",
                             )}
                           />
                           Más votados
                         </button>
                       </div>
                     </fieldset>

                     <div className="space-y-1.5">
                       <label className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         <Music className="h-3 w-3 text-[#D4FF00]" /> Género
                       </label>
                       <select
                         value={draftFilters.genre}
                         onChange={(event) =>
                           setDraftFilters((current) => ({ ...current, genre: event.target.value }))
                         }
                         className="w-full rounded-2xl border border-white/[0.08] border-t-white/[0.14] bg-[#14171F] px-3 py-2 text-xs font-semibold text-white focus:border-[#D4FF00] focus:outline-none transition-colors"
                       >
                         {genreOptions.map((option) => (
                           <option key={option.id} value={option.id}>
                             {option.label}
                           </option>
                         ))}
                       </select>
                     </div>

                     <div className="space-y-1.5">
                       <label className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         <MapPin className="h-3 w-3 text-[#D4FF00]" /> Lugar / zona
                       </label>
                       <input
                         value={draftFilters.location}
                         onChange={(event) =>
                           setDraftFilters((current) => ({ ...current, location: event.target.value }))
                         }
                         placeholder={country === "AR" ? "Ej. Palermo, Córdoba..." : "Ej. Montevideo, Pocitos..."}
                         className="w-full rounded-2xl border border-white/[0.08] border-t-white/[0.14] bg-[#14171F] px-3 py-2 text-xs font-semibold text-white placeholder-neutral-500 focus:border-[#D4FF00] focus:outline-none transition-colors"
                       />
                     </div>

                     <fieldset className="space-y-1.5">
                       <legend className="flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         <Tag className="h-3 w-3 text-[#D4FF00]" /> Tipo de precio
                       </legend>
                       <div className="flex rounded-2xl border border-white/[0.06] bg-black/40 p-1">
                         {[
                           { id: "all", label: "Todos" },
                           { id: "free", label: "Gratis" },
                           { id: "paid", label: "De pago" },
                         ].map((option) => (
                           <button
                             key={option.id}
                             type="button"
                             onClick={() =>
                               setDraftFilters((current) => ({
                                 ...current,
                                 priceType: option.id as EventFilters["priceType"],
                               }))
                             }
                             className={cn(
                               "flex-1 rounded-xl py-1.5 text-xs font-extrabold transition-all cursor-pointer",
                               draftFilters.priceType === option.id
                                 ? "bg-[#D4FF00] text-neutral-950 shadow-sm"
                                 : "text-neutral-400 hover:text-white",
                             )}
                           >
                             {option.label}
                           </button>
                         ))}
                       </div>
                     </fieldset>

                     <div className="grid grid-cols-2 gap-3">
                       <label className="space-y-1.5 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         Precio mínimo
                         <input
                           type="number"
                           min="0"
                           step="0.01"
                           value={draftFilters.minPrice}
                           onChange={(event) =>
                             setDraftFilters((current) => ({ ...current, minPrice: event.target.value }))
                           }
                           className="w-full rounded-2xl border border-white/[0.08] border-t-white/[0.14] bg-[#14171F] px-3 py-2 text-xs text-white focus:border-[#D4FF00] focus:outline-none transition-colors"
                         />
                       </label>
                       <label className="space-y-1.5 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         Precio máximo
                         <input
                           type="number"
                           min="0"
                           step="0.01"
                           value={draftFilters.maxPrice}
                           onChange={(event) =>
                             setDraftFilters((current) => ({ ...current, maxPrice: event.target.value }))
                           }
                           className="w-full rounded-2xl border border-white/[0.08] border-t-white/[0.14] bg-[#14171F] px-3 py-2 text-xs text-white focus:border-[#D4FF00] focus:outline-none transition-colors"
                         />
                       </label>
                     </div>

                     <div className="grid grid-cols-2 gap-2.5">
                       <label className="min-w-0 flex flex-col gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         <span>Desde</span>
                         <input
                           type="date"
                           value={draftFilters.startDate}
                           onChange={(event) =>
                             setDraftFilters((current) => ({ ...current, startDate: event.target.value }))
                           }
                           className="block w-full max-w-[136px] sm:max-w-full min-w-0 box-border appearance-none rounded-2xl border border-white/[0.08] border-t-white/[0.14] bg-[#14171F] px-2.5 py-2 text-[11px] text-white focus:border-[#D4FF00] focus:
 transition-colors"
                         />
                       </label>
                       <label className="min-w-0 flex flex-col gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-neutral-400">
                         <span>Hasta</span>
                         <input
                           type="date"
                           value={draftFilters.endDate}
                           onChange={(event) =>
                             setDraftFilters((current) => ({ ...current, endDate: event.target.value }))
                           }
                           className="block w-full max-w-[136px] sm:max-w-full min-w-0 box-border appearance-none rounded-2xl border border-white/[0.08] border-t-white/[0.14] bg-[#14171F] px-2.5 py-2 text-[11px] text-white focus:border-[#D4FF00] focus:
 transition-colors"
                         />
                       </label>
                     </div>
                   </div>

                   <div className="pt-4 border-t border-white/10 space-y-2">
                     <Button type="submit" size="full" disabled={isLoadingEvents}>
                       {isLoadingEvents ? <Loader2 className="h-4 w-4 animate-spin" /> : <Filter className="h-4 w-4" />}
                       Aplicar filtros
                     </Button>
                     {activeFilters > 0 && (
                       <Button
                         type="button"
                         variant="outline"
                         size="full"
                         onClick={() => {
                           clearFilters();
                           setSortBy("date");
                           setShowFilters(false);
                         }}
                       >
                         Limpiar todos los filtros
                       </Button>
                     )}
                   </div>
                 </form>
               </div>
             </div>
           )}

           {/* Live Activity Banner */}
           <div ref={liveBannerRef} className="flow-root !my-0">
             <LiveEventBanner />
           </div>

           {/* Punto de anclaje para fijar el bloque bajo el header */}
           <div ref={collapseAnchorRef} aria-hidden="true" className="!my-0 !p-0 h-0" />

           {/* Bloque fijo: destacados, tarjeta de organizadores y filtros. Se achica con el scroll (ver el efecto de arriba). */}
           <div
             ref={stickyBarRef}
             style={{ top: headerHeight }}
             className="sticky z-30 -mx-5 px-5 md:-mx-6 md:px-6 bg-bg !mt-0 !mb-0"
           >
             <HeaderGlow src={glowSrc} className="-z-10" />
             {showFeaturedRail && (
               <FeaturedRail
                 events={featuredEvents}
                 isLoading={isLoadingFeatured}
                 titleRef={featuredTitleRef}
               />
             )}

             {/* "¿Organizás un evento?": justo debajo de destacados; se pliega con el scroll y queda el "+". */}
             {showSubmitBanner && (
               <div ref={submitBannerRef} className="overflow-hidden">
                 <div ref={submitBannerInnerRef} className="pt-4">
                   <OrganizerCta onOpen={openOrganizers} />
                 </div>
               </div>
             )}

             {/* Filtros del listado: voy!, ¿Cuándo?, Ubicación */}
             <div
               ref={filtersContainerRef}
               className="relative -mx-5 px-5 md:-mx-6 md:px-6"
             >
               {/* Mismo aire arriba y abajo. Va como padding de la fila que scrollea para que no corte la sombra del vidrio. */}
               <div
                 className={cn(
                   "flex items-center gap-1.5 overflow-x-auto hide-scrollbar whitespace-nowrap -mx-5 px-5 md:mx-0 md:px-0",
                   isMonthView ? "py-4" : "py-[25px]",
                 )}
               >
             {/* País de un link: no es el propio, se saca con la X. */}
             {linkCountry && (
               <button
                 type="button"
                 onClick={leaveLinkCountry}
                 aria-label={`Dejar de ver eventos de ${linkCountryInfo?.name}`}
                 data-active
                 className="home-chip glass gap-[5px] pl-2.5 pr-2 focus-visible:outline-2 focus-visible:outline-accent"
               >
                 <span aria-hidden="true">{linkCountryInfo?.flag}</span>
                 {linkCountryInfo?.name}
                 <X className="size-3" aria-hidden="true" />
               </button>
             )}

             {/* Filtro 1: voy! */}
             <div
               data-active={showGoingOnly || undefined}
               className="home-chip glass"
             >
               <button
                 type="button"
                 aria-pressed={showGoingOnly}
                 onClick={() => {
                   setShowGoingOnly((current) => !current);
                   setIsWhenOpen(false);
                   setIsGenreOpen(false);
                   setIsDatesOpen(false);
                 }}
                 className={cn(
                   "inline-flex items-center focus-visible:outline-2 focus-visible:outline-accent",
                   showGoingOnly ? "pl-2.5 pr-1" : "px-2.5",
                 )}
               >
                 voy!
               </button>

               {showGoingOnly && (
                 <button
                   type="button"
                   onPointerDown={(e) => e.stopPropagation()}
                   onTouchStart={(e) => e.stopPropagation()}
                   onClick={(e) => {
                     e.preventDefault();
                     e.stopPropagation();
                     setShowGoingOnly(false);
                   }}
                   className="z-20 w-7 flex items-center justify-center active:scale-90 transition-transform"
                   title="Quitar filtro voy!"
                   aria-label="Quitar filtro voy!"
                 >
                   <X className="size-3 pointer-events-none" aria-hidden="true" />
                 </button>
               )}
             </div>

             {/* Filtro Afters: solo afters próximos o en curso, agrupados por noche. */}
             <div
               data-active={showAfters || undefined}
               className="home-chip glass"
             >
               <button
                 type="button"
                 aria-pressed={showAfters}
                 onClick={() => (showAfters ? setShowAfters(false) : openAftersFilter())}
                 className={cn(
                   "flex items-center gap-[5px] focus-visible:outline-2 focus-visible:outline-accent",
                   showAfters ? "pl-2.5 pr-1" : "px-2.5",
                 )}
               >
                 <Moon aria-hidden="true" className="size-3 shrink-0" />
                 Afters
               </button>
               {showAfters && (
                 <button
                   type="button"
                   onPointerDown={(e) => e.stopPropagation()}
                   onTouchStart={(e) => e.stopPropagation()}
                   onClick={(e) => {
                     e.preventDefault();
                     e.stopPropagation();
                     setShowAfters(false);
                   }}
                   className="z-20 w-7 flex items-center justify-center active:scale-90 transition-transform"
                   title="Quitar filtro Afters"
                   aria-label="Quitar filtro Afters"
                 >
                   <X className="size-3 pointer-events-none" aria-hidden="true" />
                 </button>
               )}
             </div>

             {/* Filtro 2: ¿Cuándo? En la Vista Mes no hace falta: solo queda si ya había una fecha aplicada, para poder sacarla. */}
             {(!isMonthView || isDateActive) && (
             <div
               data-active={isDateActive || undefined}
               className="home-chip glass"
             >
               <button
                 type="button"
                 onClick={() => {
                   setActiveSheetType("when");
                   setIsWhenOpen((prev) => !prev);
                   setIsGenreOpen(false);
                   setIsDatesOpen(false);
                 }}
                 className={cn(
                   "flex items-center gap-[5px] focus-visible:outline-2 focus-visible:outline-accent",
                   isDateActive ? "pl-2.5 pr-1" : "pl-2.5 pr-2.5",
                 )}
               >
                 <Calendar
                   aria-hidden="true"
                   className="size-3 shrink-0"
                 />
                 <span className="max-w-[120px] sm:max-w-none truncate">{getDateLabel()}</span>
                 {!isDateActive && (
                   <ChevronDown
                     className={cn(
                       "size-2.5 opacity-60 transition-transform duration-200 shrink-0",
                       isWhenOpen && "rotate-180",
                     )}
                   />
                 )}
               </button>

               {isDateActive && (
                 <button
                   type="button"
                   onPointerDown={(e) => e.stopPropagation()}
                   onTouchStart={(e) => e.stopPropagation()}
                   onClick={(e) => {
                     e.preventDefault();
                     e.stopPropagation();
                     clearDateFilter();
                   }}
                   className="z-20 w-7 flex items-center justify-center active:scale-90 transition-transform"
                   title="Quitar filtro de fecha"
                   aria-label="Quitar filtro de fecha"
                 >
                   <X className="size-3 pointer-events-none" aria-hidden="true" />
                 </button>
               )}
             </div>
             )}

             {/* Filtro 3: Ubicación */}
             <div
               data-active={isLocationActive || undefined}
               className="home-chip glass"
             >
               <button
                 type="button"
                 onClick={() => {
                   setActiveSheetType("location");
                   setCityQuery(appliedFilters.location);
                   setIsGenreOpen((prev) => !prev);
                   setIsWhenOpen(false);
                   setIsDatesOpen(false);
                 }}
                 className={cn(
                   "flex items-center gap-[5px] focus-visible:outline-2 focus-visible:outline-accent",
                   isLocationActive ? "pl-2.5 pr-1" : "pl-2.5 pr-2.5",
                 )}
               >
                 <MapPin
                   aria-hidden="true"
                   className="size-3 shrink-0"
                 />
                 <span className="max-w-[120px] sm:max-w-none truncate">{getLocationLabel()}</span>
                 {!isLocationActive && (
                   <ChevronDown
                     className={cn(
                       "size-2.5 opacity-60 transition-transform duration-200 shrink-0",
                       isGenreOpen && "rotate-180",
                     )}
                   />
                 )}
               </button>

               {isLocationActive && (
                 <button
                   type="button"
                   onPointerDown={(e) => e.stopPropagation()}
                   onTouchStart={(e) => e.stopPropagation()}
                   onClick={(e) => {
                     e.preventDefault();
                     e.stopPropagation();
                     clearLocationFilter();
                   }}
                   className="z-20 w-7 flex items-center justify-center active:scale-90 transition-transform"
                   title="Quitar filtro de ubicación"
                   aria-label="Quitar filtro de ubicación"
                 >
                   <X className="size-3 pointer-events-none" aria-hidden="true" />
                 </button>
               )}
             </div>
               </div>

  
               {/* Menú flotante de ¿Cuándo? (Desktop) */}
               {isWhenOpen && (
                 <div className="hidden md:block absolute left-6 top-full mt-1.5 w-72 rounded-2xl border border-white/10 bg-[#14171F] p-1.5 shadow-2xl shadow-black/90 z-50 animate-in fade-in zoom-in-95 duration-150 backdrop-blur-xl">
                   <div className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-neutral-400">
                     ¿Cuándo?
                   </div>
                   {[
                     { id: "weekend", label: "Este finde", desc: "Vie a Dom" },
                     { id: "week", label: "Próximos 7 días", desc: "Semana entrante" },
                     { id: "month", label: "Este mes", desc: "Mes en curso" },
                   ].map((opt) => {
                     const isSelected = temporalPreset === opt.id;
                     return (
                       <button
                         key={opt.id}
                         type="button"
                         onClick={() => {
                           setIsDatesOpen(false);
                           handleSelectTemporal(opt.id as TemporalPreset);
                         }}
                         className={cn(
                           "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-bold transition-all cursor-pointer",
                           isSelected
                             ? "bg-[#D4FF00]/15 text-[#D4FF00]"
                             : "text-neutral-300 hover:bg-white/5 hover:text-white",
                         )}
                       >
                         <div className="flex flex-col text-left">
                           <span>{opt.label}</span>
                           <span className="text-[10px] font-normal text-neutral-500">{opt.desc}</span>
                         </div>
                         {isSelected && <Check className="h-3.5 w-3.5 text-[#D4FF00]" />}
                       </button>
                     );
                   })}
  
                   {/* Opción para seleccionar fechas específicas */}
                   <button
                     type="button"
                     onClick={() => setIsDatesOpen((prev) => !prev)}
                     className={cn(
                       "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-bold transition-all cursor-pointer",
                       isCustomDateActive || isDatesOpen
                         ? "bg-[#D4FF00]/15 text-[#D4FF00]"
                         : "text-neutral-300 hover:bg-white/5 hover:text-white",
                     )}
                   >
                     <div className="flex flex-col text-left">
                       <span>Seleccionar fechas</span>
                       <span className="text-[10px] font-normal text-neutral-500">
                         Elegir rango en el calendario
                       </span>
                     </div>
                     <ChevronDown
                       className={cn(
                         "h-3.5 w-3.5 transition-transform duration-200",
                         isDatesOpen && "rotate-180",
                       )}
                     />
                   </button>
  
                   {isDatesOpen && (
                     <div className="mt-1.5 border-t border-white/10 px-2 pt-2.5 pb-1.5 space-y-2.5 animate-in fade-in duration-150">
                       <div className="grid grid-cols-2 gap-2">
                         <label className="min-w-0 flex flex-col gap-1 text-[10px] font-extrabold uppercase tracking-wider text-neutral-400">
                           <span>Desde</span>
                           <input
                             type="date"
                             value={draftFilters.startDate}
                             onChange={(event) =>
                               setDraftFilters((current) => ({ ...current, startDate: event.target.value }))
                             }
                             className="block w-full max-w-[122px] min-w-0 box-border appearance-none rounded-xl border border-white/10 bg-[#0B0D10] px-2 py-1.5 text-[11px] text-white focus:border-[#D4FF00] focus:outline-none transition-colors"
                           />
                         </label>
                         <label className="min-w-0 flex flex-col gap-1 text-[10px] font-extrabold uppercase tracking-wider text-neutral-400">
                           <span>Hasta</span>
                           <input
                             type="date"
                             value={draftFilters.endDate}
                             onChange={(event) =>
                               setDraftFilters((current) => ({ ...current, endDate: event.target.value }))
                             }
                             className="block w-full max-w-[122px] min-w-0 box-border appearance-none rounded-xl border border-white/10 bg-[#0B0D10] px-2 py-1.5 text-[11px] text-white focus:border-[#D4FF00] focus:outline-none transition-colors"
                           />
                         </label>
                       </div>
                       <button
                         type="button"
                         onClick={applyCustomDates}
                         className="w-full rounded-xl bg-[#D4FF00] py-2 text-xs font-black uppercase tracking-wider text-neutral-950 hover:bg-[#bce400] transition-colors cursor-pointer"
                       >
                         Aplicar fechas
                       </button>
                     </div>
                   )}
  
                   {isDateActive && (
                     <>
                       <div className="my-1 border-t border-white/10" />
                       <button
                         type="button"
                         onClick={clearDateFilter}
                         className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-neutral-400 hover:bg-white/5 hover:text-white transition-all cursor-pointer"
                       >
                         <span>Cualquier fecha</span>
                         <X className="h-3 w-3" />
                       </button>
                     </>
                   )}
                 </div>
               )}
  
               {/* Menú flotante de Ubicación (Desktop) */}
               {isGenreOpen && (
                 <div className="hidden md:block absolute left-6 top-full mt-1.5 w-72 rounded-2xl border border-white/[0.08] border-t-white/[0.16] bg-[#14171F]/95 p-3 shadow-2xl shadow-black/80 z-50 animate-in fade-in zoom-in-95 duration-150 backdrop-blu
   space-y-2.5">
                   <div className="px-1 text-[10px] font-black uppercase tracking-wider text-neutral-400">
                     Ubicación
                   </div>
                   <form
                     onSubmit={(e) => {
                       e.preventDefault();
                       applyLocationFilter(cityQuery);
                     }}
                     className="flex items-center gap-2 rounded-xl bg-[#0B0D10] px-3 py-2 border border-white/10 focus-within:border-[#D4FF00]"
                   >
                     <Search className="h-3.5 w-3.5 text-[#D4FF00] shrink-0" />
                     <input
                       type="text"
                       value={cityQuery}
                       onChange={(e) => setCityQuery(e.target.value)}
                       placeholder="Buscar ciudad..."
                       className="w-full bg-transparent text-xs text-white placeholder-neutral-500 focus:outline-none"
                     />
                     {cityQuery && (
                       <button
                         type="button"
                         onClick={(e) => {
                           e.preventDefault();
                           e.stopPropagation();
                           clearLocationFilter();
                         }}
                         className="p-0.5 text-neutral-400 hover:text-white cursor-pointer"
                         aria-label="Limpiar ubicación"
                       >
                         <X className="size-4 pointer-events-none" aria-hidden="true" />
                       </button>
                     )}
                   </form>
                   <div className="max-h-48 overflow-y-auto space-y-1 hide-scrollbar">
                     {filteredCitySuggestions.map((city) => {
                       const isSelected =
                         appliedFilters.location.toLowerCase() === city.toLowerCase();
                       return (
                         <button
                           key={city}
                           type="button"
                           onClick={() => applyLocationFilter(city)}
                           className={cn(
                             "flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-bold transition-all cursor-pointer",
                             isSelected
                               ? "bg-[#D4FF00]/15 text-[#D4FF00]"
                               : "text-neutral-300 hover:bg-white/5 hover:text-white",
                           )}
                         >
                           <span className="flex items-center gap-2">
                             <MapPin className="h-3.5 w-3.5 text-neutral-400" />
                             {city}
                           </span>
                           {isSelected && <Check className="h-3.5 w-3.5 text-[#D4FF00]" />}
                         </button>
                       );
                     })}
                     {cityQuery.trim() &&
                       !filteredCitySuggestions.some(
                         (c) => c.toLowerCase() === cityQuery.trim().toLowerCase(),
                       ) && (
                         <button
                           type="button"
                           onClick={() => applyLocationFilter(cityQuery)}
                           className="flex w-full items-center justify-between rounded-xl bg-[#D4FF00]/15 px-2.5 py-2 text-xs font-bold text-[#D4FF00] cursor-pointer"
                         >
                           <span>Buscar &ldquo;{cityQuery.trim()}&rdquo;</span>
                           <ArrowRight className="h-3.5 w-3.5" />
                         </button>
                       )}
                   </div>
  
                   {isLocationActive && (
                     <>
                       <div className="my-1 border-t border-white/[0.06]" />
                       <button
                         type="button"
                         onClick={clearLocationFilter}
                         className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] font-semibold text-neutral-400 hover:bg-white/5 hover:text-white transition-all cursor-pointer"
                       >
                         <span>Todas las ubicaciones</span>
                         <X className="h-3 w-3" />
                       </button>
                     </>
                   )}
                 </div>
               )}
             </div>
           </div>

           {/* Espaciador dinámico que recupera la altura colapsada */}
           <div ref={collapseSpacerRef} aria-hidden="true" className="!my-0 !p-0" />

           {/* Afters: título y cantidad. Eventos: el primer día ("HOY Vie 11 dic") con el selector de vista a la derecha (en la Vista Mes lo lleva el primer mes). */}
           {showAfters ? (
             <div className="flex items-center justify-between gap-3 pt-2">
               <h2 className="font-display text-[22px] md:text-[28px] m-0 truncate min-w-0">Afters</h2>
               <div className="flex items-center gap-3 shrink-0">
                 {aftersList.status === "ready" && (
                   <span className="text-[13px] text-ink-2">
                     <span className="num-mono text-ink">{visibleAfters.length}</span> próximos
                   </span>
                 )}
                 <Button
                   variant="secondary"
                   size="sm"
                   onClick={() => requireKyc(() => router.push("/afters/new"))}
                   className="hidden lg:inline-flex"
                 >
                   <Plus className="size-4" aria-hidden="true" /> Subir un after
                 </Button>
               </div>
             </div>
           ) : showMonth ? null : (
             <div className="!mb-3.5 flex items-center justify-between gap-3 min-h-[30px]">
               {firstDay ? <DayHeader id={`day-${firstDay.key}`} label={firstDay.label} detail={firstDay.detail} /> : <span />}
               {viewSwitch}
             </div>
           )}

           {/* Chips de Filtros Activos */}
           {hasActiveChips && (
             <div className="flex flex-wrap items-center gap-1.5 pt-0.5 animate-fade-in">
               <span className="label-mono text-ink-3 mr-0.5">Filtros</span>
               {appliedFilters.location && (
                 <span className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border border-white/10 bg-surface text-[13px] font-medium text-ink">
                   Zona: {appliedFilters.location}
                   <button
                     type="button"
                     onClick={() => removeSingleFilter("location")}
                     className="size-8 rounded-full flex items-center justify-center hover:bg-white/10"
                     title="Quitar zona"
                   >
                     <X className="h-3 w-3" />
                   </button>
                 </span>
               )}
               {appliedFilters.priceType !== "all" && (
                 <span className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border border-white/10 bg-surface text-[13px] font-medium text-ink">
                   {appliedFilters.priceType === "free" ? "Gratis" : "De pago"}
                   <button
                     type="button"
                     onClick={() => removeSingleFilter("priceType")}
                     className="size-8 rounded-full flex items-center justify-center hover:bg-white/10"
                     title="Quitar precio"
                   >
                     <X className="h-3 w-3" />
                   </button>
                 </span>
               )}
               {(appliedFilters.minPrice || appliedFilters.maxPrice) && (
                 <span className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border border-white/10 bg-surface text-[13px] font-medium text-ink">
                   ${appliedFilters.minPrice || "0"} - ${appliedFilters.maxPrice || "∞"}
                   <button
                     type="button"
                     onClick={() => removeSingleFilter("price")}
                     className="size-8 rounded-full flex items-center justify-center hover:bg-white/10"
                     title="Quitar rango de precio"
                   >
                     <X className="h-3 w-3" />
                   </button>
                 </span>
               )}
               {sortBy === "popular" && (
                 <span className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border border-accent/40 bg-accent/12 text-[13px] font-semibold text-accent">
                   <Flame className="h-3 w-3 fill-[#D4FF00]" />
                   Más votados
                   <button
                     type="button"
                     onClick={() => setSortBy("date")}
                     className="size-8 rounded-full flex items-center justify-center hover:bg-white/10"
                     title="Quitar más votados"
                   >
                     <X className="h-3 w-3" />
                   </button>
                 </span>
               )}
               {debouncedQuery && (
                 <span className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border border-accent/40 bg-accent/12 text-[13px] font-semibold text-accent">
                   &ldquo;{debouncedQuery}&rdquo;
                   <button
                     type="button"
                     onClick={() => setSearchQuery("")}
                     className="size-8 rounded-full flex items-center justify-center hover:bg-white/10"
                     title="Quitar búsqueda"
                   >
                     <X className="h-3 w-3" />
                   </button>
                 </span>
               )}
               <button
                 type="button"
                 onClick={clearFilters}
                 className="h-9 px-2 text-[13px] font-semibold text-accent hover:text-accent-hover"
               >
                 Limpiar todo
               </button>
             </div>
           )}

           {/* Listado de Eventos (Skeleton, Error o Vistas) */}
           {needsLoginForGoing ? (
             <div className="space-y-3 rounded-card border border-line bg-surface p-8 text-center">
               <Lock className="mx-auto size-8 text-ink-3" aria-hidden="true" />
               <p className="text-base font-semibold">Ingresá para ver a qué vas</p>
               <p className="text-sm text-ink-2">
                 {showAfters ? "Tus afters confirmados están en tu cuenta." : "Los eventos que marcaste con “Voy” están en tu cuenta."}
               </p>
               <Button size="sm" onClick={goToLogin}>
                 Iniciar sesión
               </Button>
             </div>
           ) : showAfters ? (
             <AftersFilterResults
               afters={visibleAfters}
               status={aftersList.status}
               onRetry={() => void aftersList.reload()}
               onlyGoing={showGoingOnly}
             />
           ) : !hasLoaded || (isLoadingEvents && events.length === 0) ? (
             viewMode === "calendar" ? (
               <div className="month-grid month-grid--days -mx-2 pt-[18px]" aria-hidden="true">
                 {Array.from({ length: 35 }).map((_, i) => (
                   <div key={i} className="month-day">
                     <span className="month-day__poster bg-[#16161A] animate-pulse" />
                   </div>
                 ))}
               </div>
             ) : viewMode === "list" ? (
               <div className={AGENDA_LAYOUT} aria-hidden="true">
                 {[1, 2, 3, 4, 5, 6].map((item) => (
                   <div key={item} className="h-[76px] rounded-[14px] bg-[#16161A] animate-pulse" />
                 ))}
               </div>
             ) : (
               <div className={POSTER_LAYOUT} aria-hidden="true">
                 {[1, 2, 3, 4, 5, 6].map((item) => (
                   <div key={item} className="flex flex-col gap-2">
                     <div className="aspect-[169/212] rounded-[16px] bg-[#16161A] animate-pulse" />
                     <div className="h-3.5 w-3/4 rounded-full bg-[#16161A] animate-pulse" />
                     <div className="h-3 w-1/2 rounded-full bg-[#16161A] animate-pulse" />
                   </div>
                 ))}
               </div>
             )
           ) : eventsError && events.length === 0 ? (
             <div className="space-y-4 rounded-card border border-danger/30 bg-surface p-8 text-center">
               <RefreshCw className="mx-auto size-7 text-danger" aria-hidden="true" />
               <p className="text-base font-semibold">No pudimos cargar los eventos.</p>
               <Button
                 size="sm"
                 variant="outline"
                 onClick={() =>
                   void fetchEvents({ filters: appliedFilters, offset: 0, append: false })
                 }
               >
                 Reintentar
               </Button>
             </div>
           ) : displayEvents.length > 0 ? (
             viewMode === "calendar" ? (
               <div key="calendar" className="tab-panel-in">
                 <EventCalendarView
                   events={displayEvents}
                   onToggleGoing={toggleGoing}
                   onOpenMenu={openMenu}
                   openMenuId={menu?.id}
                   viewSwitch={viewSwitch}
                   stickyHeight={stickyHeight}
                 />
               </div>
             ) : (
               <div key={viewMode === "list" ? "list" : "grid"} className="tab-panel-in flex flex-col gap-[30px]">
                 {dayGroups.map((group, groupIndex) => (
                   <section
                     key={group.key}
                     aria-labelledby={`day-${group.key}`}
                     className="flex flex-col gap-3.5"
                     style={dayGroupStyle(viewMode, group.events.length, groupIndex)}
                   >
                     {/* El encabezado del primer día va arriba, junto al selector de vista. */}
                     {groupIndex > 0 && <DayHeader id={`day-${group.key}`} label={group.label} detail={group.detail} />}
                     {viewMode === "list" ? (
                       <div className={AGENDA_LAYOUT}>
                         {group.events.map((event, eventIndex) => (
                           <EventAgendaRow
                             key={event.id}
                             event={event}
                             onToggleGoing={toggleGoing}
                             onOpenMenu={openMenu}
                             priority={groupIndex === 0 && eventIndex < 6}
                             hidden={menu?.id === event.id}
                           />
                         ))}
                       </div>
                     ) : (
                       <div className={POSTER_LAYOUT}>
                         {group.events.map((event, eventIndex) => (
                           <EventPosterCard
                             key={event.id}
                             event={event}
                             onToggleGoing={toggleGoing}
                             onOpenMenu={openMenu}
                             priority={groupIndex === 0 && eventIndex < 4}
                             hidden={menu?.id === event.id}
                           />
                         ))}
                       </div>
                     )}
                   </section>
                 ))}
               </div>
             )
           ) : (
             <div className="space-y-3 rounded-card border border-line bg-surface p-8 text-center">
               <Film className="mx-auto size-8 text-ink-3" aria-hidden="true" />
               <p className="text-base font-semibold">
                 {showGoingOnly ? "Todavía no marcaste que vas a un evento" : "No hay próximos eventos con esos filtros"}
               </p>
               <p className="text-sm text-ink-2">
                 {showGoingOnly
                   ? "Cuando marques “Voy”, lo vas a encontrar acá."
                   : "Probá ampliar el rango o limpiar los filtros."}
               </p>
               {showGoingOnly ? (
                 <Button size="sm" onClick={() => setShowGoingOnly(false)}>
                   Explorar eventos
                 </Button>
               ) : (
                 <Button size="sm" onClick={clearFilters}>
                   Limpiar filtros
                 </Button>
               )}
             </div>
           )}

           {/* Loader de Scroll Infinito */}
           {!showAfters && isLoadingEvents && events.length > 0 && (
             <RootLoader size="xs" ariaLabel="Cargando más eventos" className="pt-6 pb-2" />
           )}

           {!showAfters && <div ref={sentinelRef} className="!mb-2 h-6 w-full pointer-events-none" />}

           {/* Final de la lista: la lista se carga de a páginas, así que no se habla de "esta semana". */}
           {!showAfters && !needsLoginForGoing && viewMode !== "calendar" && hasLoaded && !hasMore && !isLoadingEvents && displayEvents.length > 0 && (
             <p className="m-0 pb-4 text-center text-[13px] text-[#8E8E93]">Eso es todo por ahora</p>
           )}
         </div>
       </PullToRefresh>

       {/* Filtros en el celular: la hoja de vidrio de la app (GlassSheet, igual a la del RRPP en el evento). En escritorio
          van los menús flotantes de arriba. Los toques adentro no cierran el filtro (bottomSheetRef). */}
      <GlassSheet
        open={(isWhenOpen || isGenreOpen) && !isWideScreen}
        onClose={closeFilterSheet}
        title={activeSheetType === "when" ? "¿Cuándo?" : "Ubicación"}
      >
        <div ref={bottomSheetRef} className="flex flex-col gap-3 px-2 pt-2">
          {activeSheetType === "when" ? (
            <>
              <div className={FILTER_GROUP}>
                {[
                  { id: "weekend", label: "Este finde", desc: "Vie a Dom" },
                  { id: "week", label: "Próximos 7 días", desc: "Semana entrante" },
                  { id: "month", label: "Este mes", desc: "Mes en curso" },
                ].map((opt) => {
                  const isSelected = temporalPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        setIsDatesOpen(false);
                        handleSelectTemporal(opt.id as TemporalPreset);
                      }}
                      className={FILTER_ROW}
                    >
                      <span className="flex min-w-0 flex-col text-left">
                        <span className={cn("text-[16px] leading-tight", isSelected ? "font-semibold text-accent" : "text-ink")}>
                          {opt.label}
                        </span>
                        <span className="text-[13px] leading-tight text-ink-3">{opt.desc}</span>
                      </span>
                      {isSelected && <Check className="size-5 shrink-0 text-accent" strokeWidth={2.4} aria-hidden="true" />}
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-expanded={isDatesOpen}
                  onClick={() => setIsDatesOpen((prev) => !prev)}
                  className={FILTER_ROW}
                >
                  <span className="flex min-w-0 flex-col text-left">
                    <span
                      className={cn(
                        "text-[16px] leading-tight",
                        isCustomDateActive ? "font-semibold text-accent" : "text-ink",
                      )}
                    >
                      Elegir fechas
                    </span>
                    <span className="text-[13px] leading-tight text-ink-3">Desde y hasta qué día</span>
                  </span>
                  <ChevronDown
                    className={cn("size-5 shrink-0 text-ink-3 transition-transform duration-200", isDatesOpen && "rotate-180")}
                    aria-hidden="true"
                  />
                </button>
                {isDatesOpen && (
                  <div className="flex flex-col gap-3 px-4 pt-1 pb-4 animate-fade-in">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-ink-3">
                        <span>Desde</span>
                        <input
                          type="date"
                          value={draftFilters.startDate}
                          onChange={(event) =>
                            setDraftFilters((current) => ({ ...current, startDate: event.target.value }))
                          }
                          className="new-chat__field box-border block h-11 w-full min-w-0 appearance-none rounded-xl border-0 px-3 text-[15px] text-ink focus:outline-none"
                        />
                      </label>
                      <label className="flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-ink-3">
                        <span>Hasta</span>
                        <input
                          type="date"
                          value={draftFilters.endDate}
                          onChange={(event) =>
                            setDraftFilters((current) => ({ ...current, endDate: event.target.value }))
                          }
                          className="new-chat__field box-border block h-11 w-full min-w-0 appearance-none rounded-xl border-0 px-3 text-[15px] text-ink focus:outline-none"
                        />
                      </label>
                    </div>
                    <button type="button" onClick={applyCustomDates} className={FILTER_PRIMARY}>
                      Aplicar fechas
                    </button>
                  </div>
                )}
              </div>

              {isDateActive && (
                <button type="button" onClick={clearDateFilter} className={FILTER_SECONDARY}>
                  <X className="size-4" aria-hidden="true" />
                  Sacar el filtro de fecha
                </button>
              )}
            </>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyLocationFilter(cityQuery);
                }}
                className="new-chat__field flex h-11 shrink-0 items-center gap-2.5 rounded-full pl-3.5 pr-1.5"
              >
                <Search className="size-[18px] shrink-0 text-ink-3" aria-hidden="true" />
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder={country === "AR" ? "Buscar ciudad (ej. Palermo, Córdoba)" : "Buscar ciudad (ej. Montevideo, Punta del Este)"}
                  aria-label="Buscar ciudad o zona"
                  className="min-w-0 flex-1 bg-transparent text-[16px] text-ink placeholder:text-ink-3 focus:outline-none"
                />
                {cityQuery && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setCityQuery("");
                      if (isLocationActive) {
                        const next = { ...appliedFilters, location: "" };
                        setDraftFilters(next);
                        setAppliedFilters(next);
                        void fetchEvents({
                          filters: next,
                          offset: 0,
                          append: false,
                          query: debouncedQuery,
                        }).catch(() => undefined);
                      }
                    }}
                    className="flex size-8 shrink-0 items-center justify-center rounded-full text-ink-3 hover:text-ink touch-manipulation"
                    aria-label="Limpiar ubicación"
                  >
                    <X className="size-4 pointer-events-none" aria-hidden="true" />
                  </button>
                )}
              </form>

              {filteredCitySuggestions.length > 0 && (
                <div className={FILTER_GROUP}>
                  {filteredCitySuggestions.map((city) => {
                    const isSelected = appliedFilters.location.toLowerCase() === city.toLowerCase();
                    return (
                      <button
                        key={city}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => applyLocationFilter(city)}
                        className={cn(FILTER_ROW, "min-h-[52px]")}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <MapPin className={cn("size-[18px] shrink-0", isSelected ? "text-accent" : "text-ink-3")} aria-hidden="true" />
                          <span className={cn("truncate text-[16px]", isSelected ? "font-semibold text-accent" : "text-ink")}>
                            {city}
                          </span>
                        </span>
                        {isSelected && <Check className="size-5 shrink-0 text-accent" strokeWidth={2.4} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {cityQuery.trim() &&
                !filteredCitySuggestions.some((c) => c.toLowerCase() === cityQuery.trim().toLowerCase()) && (
                  <button type="button" onClick={() => applyLocationFilter(cityQuery)} className={FILTER_PRIMARY}>
                    <Search className="size-[18px]" aria-hidden="true" />
                    <span className="truncate">Buscar en &ldquo;{cityQuery.trim()}&rdquo;</span>
                  </button>
                )}

              {isLocationActive && (
                <button type="button" onClick={clearLocationFilter} className={FILTER_SECONDARY}>
                  <X className="size-4" aria-hidden="true" />
                  Sacar el filtro de ubicación
                </button>
              )}
            </>
          )}
        </div>
      </GlassSheet>

       <OrganizerSheet open={organizersOpen} onClose={() => setOrganizersOpen(false)} />
       <EventContextMenu
         event={menuEvent}
         anchor={menu?.anchor ?? null}
         isLoggedIn={isLoggedIn}
         onClose={closeMenu}
         setGoing={setGoing}
       />
     </div>
   );
 }