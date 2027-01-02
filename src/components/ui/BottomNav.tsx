"use client";

import { useState, useEffect, useRef, useSyncExternalStore, type CSSProperties } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  MessageSquare,
  Search,
  User,
} from "lucide-react";
import { RootLogo } from "@/components/ui/RootLogo";
import {
  CalendarFillIcon,
  CalendarIcon,
  GlobeFillIcon,
  GlobeIcon,
  PeopleFillIcon,
  PeopleIcon,
  PersonCircleFillIcon,
  PersonCircleIcon,
  TicketFillIcon,
  TicketIcon,
} from "@/components/ui/RootNavIcons";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { TRANSFERS_MODE } from "@/lib/features";
import { canUseTransfers } from "@/lib/transfersAccess";
import { QuickActionMenu } from "@/components/ui/QuickActionMenu";
import { Avatar } from "@/components/ui/Avatar";
import { markTabSwitch, setNavDirection } from "@/lib/navDirection";
import { isTabSliding, slideToTab, subscribeTabSlide } from "@/lib/tabPager";
import { scrollScreenToTop } from "@/lib/scrollToTop";
import { useSlidingPill } from "@/hooks/useSlidingPill";
import { useTabBubble } from "@/hooks/useTabBubble";
import { useTabDrag } from "@/hooks/useTabDrag";
import "./root-nav.css";

const subscribeMounted = () => () => {};

// Barra inferior mobile, en el orden del diseño (el mismo que usa TabSwipe para el gesto lateral).
// Icon es la versión de línea (inactiva) e IconFill la rellena (activa).
const NAV_ITEMS = [
  { label: "Eventos", href: "/events", Icon: CalendarIcon, IconFill: CalendarFillIcon },
  { label: "Comunidades", href: "/communities", Icon: GlobeIcon, IconFill: GlobeFillIcon },
  { label: "Crews", href: "/match", Icon: PeopleIcon, IconFill: PeopleFillIcon },
  { label: "Perfil", href: "/profile", Icon: PersonCircleIcon, IconFill: PersonCircleFillIcon },
];

// Transfers de entradas: solo para quien puede usarla (por ahora ADMIN, canUseTransfers), antes de Perfil.
const TRANSFERS_ITEM = { label: "Transfers", href: "/transfers", Icon: TicketIcon, IconFill: TicketFillIcon };

function navItems(withTransfers: boolean) {
  if (!withTransfers) return NAV_ITEMS;
  return [...NAV_ITEMS.slice(0, -1), TRANSFERS_ITEM, NAV_ITEMS[NAV_ITEMS.length - 1]];
}

/** Pantallas con el fondo petróleo (SectionGlow). Eventos no: su fondo sale del primer evento (HeaderGlow). */
const TEAL_SCREENS = /^\/((search|notifications|events\/submissions|communities|match|dance-ranker|transfers|rrpp|terms|privacy|support)$|(profile|settings)(\/|$))/;

export function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const items = navItems(canUseTransfers(user, TRANSFERS_MODE));

  const mounted = useSyncExternalStore(subscribeMounted, () => true, () => false);
  const [isMenuOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
    setIsVisible(true);
    // Al pasar de pestaña la pantalla nueva aparece en su propio scroll: eso no es "scrollear hacia abajo".
    lastScrollY.current = window.scrollY;
  }, [pathname]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        router.push("/search");
      }
    };

    const handleScroll = () => {
      if (isTabSliding()) return;
      const currentScrollY = window.scrollY;

      // Al inicio de la página (< 30px) la cápsula de desktop se ve y la barra de abajo tiene su tamaño completo
      if (currentScrollY <= 30) {
        setIsVisible(true);
        lastScrollY.current = currentScrollY;
        return;
      }

      const delta = currentScrollY - lastScrollY.current;

      // Hacia abajo: se oculta el header flotante de desktop y la barra de abajo se achica
      if (delta > 8) {
        setIsVisible(false);
      }
      // Hacia arriba: vuelve a aparecer
      else if (delta < -8) {
        setIsVisible(true);
      }

      lastScrollY.current = currentScrollY;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [router]);

  // Ocultar barra en registro, recuperación, onboarding y KYC (en /login se ve, como invitado)
  const isAuthOrOnboarding =
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/complete-profile" ||
    pathname === "/kyc";

  // Determinamos si deberíamos ocultar la barra en mobile según la ruta
  const hideOnMobile =
    (pathname === "/chat" &&
      (searchParams.get("from") === "feed" ||
        searchParams.get("from") === "events")) ||
    pathname === "/search" ||
    pathname.startsWith("/transfers/") ||
    pathname.startsWith("/posts/") ||
    pathname.startsWith("/events/") ||
    pathname.startsWith("/communities/") ||
    pathname.startsWith("/crews/") ||
    pathname.startsWith("/afters/") ||
    pathname.startsWith("/dance-ranker") ||
    pathname.startsWith("/chat/") ||
    searchParams.get("from") === "search";

  const isItemActive = (href: string) => {
    if (href === "/events" && (pathname === "/" || pathname === "/events"))
      return true;
    return (
      pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))
    );
  };

  // Las pantallas principales tienen el fondo petróleo (SectionGlow): el vidrio de las barras lo acompaña.
  const tone = TEAL_SCREENS.test(pathname) ? "teal" : undefined;

  // Mensajes y el buscador general van solo en Eventos, igual que en el celular (Emil, 29/12), y en sus propias pantallas.
  // Guardan su lugar aunque no se vean: si no, las pestañas se correrían al cambiar de una a otra.
  const showsInboxAndSearch = /^\/($|(events|chat|search)(\/|$))/.test(pathname);
  const eventsActionProps = showsInboxAndSearch ? {} : { "data-away": "", tabIndex: -1, "aria-hidden": true };

  // Configuración cuelga del Perfil.
  const isProfileActive = /^\/(profile|settings)(\/|$)/.test(pathname);

  // Items para la cápsula flotante de escritorio
  // Crews y Comunidades se ven siempre: sin sesión abren una pantalla que pide cuenta (AccountRequiredScreen).
  // Mismo orden e íconos que la barra de abajo.
  const desktopCenterItems = items.filter((item) => item.label !== "Perfil");

  // Items de la barra inferior mobile. Sin sesión, Perfil pasa a ser Ingresar.
  const visibleMobileItems = items.map((item) => {
    if (item.label === "Perfil") {
      if (user?.username) {
        return { ...item, href: `/profile/${user.username}` };
      }
      return { ...item, label: "Ingresar", href: "/login" };
    }
    return item;
  });

  // Pestaña actual: tocar una que está a su izquierda hace el swipe hacia la derecha (como volver).
  const activeMobileIndex = visibleMobileItems.findIndex(
    (item) =>
      isItemActive(item.href) || (item.href.startsWith("/profile") && isProfileActive),
  );

  const desktopActiveIndex = desktopCenterItems.findIndex((item) => isItemActive(item.href));

  // Al soltar la píldora arrastrada sobre otra pestaña, queda ahí mientras la ruta cambia (si no, volvería un instante
  // a la pestaña vieja). Se descarta cuando la ruta ya llegó o si la navegación no termina.
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  if (pendingIndex !== null && activeMobileIndex === pendingIndex) setPendingIndex(null);
  useEffect(() => {
    if (pendingIndex === null) return;
    const timer = setTimeout(() => setPendingIndex(null), 3000);
    return () => clearTimeout(timer);
  }, [pendingIndex]);

  // Burbuja de la barra de abajo, como la de WhatsApp (useTabBubble + src/lib/tabbarMotion.ts): se levanta, viaja
  // estirándose y se asienta con un rebote. La cápsula de escritorio sigue con su píldora (useSlidingPill).
  const navRef = useRef<HTMLElement>(null);
  const tabCount = visibleMobileItems.length;
  const bubble = useTabBubble(navRef, pendingIndex ?? activeMobileIndex, tabCount, mounted && !isAuthOrOnboarding);
  // Escritorio, igual que el toque en la barra de abajo: al apretar una pestaña la píldora va ahí en el acto, sin
  // esperar a que cargue la ruta. Se descarta cuando la ruta llega o si la navegación no termina.
  const [desktopPendingIndex, setDesktopPendingIndex] = useState<number | null>(null);
  if (desktopPendingIndex !== null && desktopActiveIndex === desktopPendingIndex) setDesktopPendingIndex(null);
  useEffect(() => {
    if (desktopPendingIndex === null) return;
    const timer = setTimeout(() => setDesktopPendingIndex(null), 3000);
    return () => clearTimeout(timer);
  }, [desktopPendingIndex]);
  const desktopShownIndex = desktopPendingIndex ?? desktopActiveIndex;
  const { pillIndex: desktopPillIndex, isMoving: isDesktopPillMoving } = useSlidingPill(desktopShownIndex);

  // Como en Instagram: tocar la pestaña en la que ya estás (también con la barra achicada) sube al tope de la pantalla
  // y la barra vuelve a su tamaño.
  const backToTop = () => {
    scrollScreenToTop();
    setIsVisible(true);
  };

  // Pasar de pantalla con el dedo: la burbuja acompaña a las pantallas (useTabPager).
  const { slide: slideBubble, slideEnd: endBubbleSlide } = bubble;
  useEffect(
    () =>
      subscribeTabSlide((event) => {
        if (event.type === "move") {
          slideBubble(event.position);
          return;
        }
        endBubbleSlide(event.index);
        if (event.changed) setPendingIndex(event.index);
      }),
    [slideBubble, endBubbleSlide],
  );

  // Va a una pestaña con las dos pantallas deslizándose juntas (como el gesto); donde no se anima, cambia al instante.
  const openTab = (index: number) => {
    const { href } = visibleMobileItems[index];
    const back = index < activeMobileIndex;
    setPendingIndex(index);
    if (slideToTab(href, back ? -1 : 1)) return;
    setNavDirection(back ? "back" : "forward");
    markTabSwitch();
    router.push(href);
  };

  // Como en WhatsApp: mantener apretado la barra agarra la píldora; al soltar sobre una pestaña se va a esa.
  const { drag, cancel: cancelDrag, handlers: dragHandlers } = useTabDrag({
    count: visibleMobileItems.length,
    padding: 6, // --root-nav-pad
    activeIndex: activeMobileIndex,
    onSelect: openTab,
    onReselect: () => backToTop(),
    onGrab: bubble.grab,
    onMove: bubble.dragTo,
    onRelease: bubble.release,
  });

  // Si la ruta cambia con el gesto a medio hacer (o el navegador nunca avisó que se soltó), la lupa no queda colgada.
  useEffect(() => {
    cancelDrag();
  }, [pathname, cancelDrag]);

  if (!mounted || isAuthOrOnboarding) return null;

  return (
    <>
      {/* 1. Cápsula de escritorio arriba (se esconde al scrollear hacia abajo): el mismo vidrio que la barra de abajo
          (root-nav.css), con la píldora de selección deslizándose entre las pestañas.
          En /login no va: repite el logo y el botón "Ingresar" de la propia pantalla (en mobile la barra de abajo sí queda). */}
      {pathname !== "/login" && (
        <header
          className={cn(
            "hidden md:flex fixed top-4 inset-x-0 z-[60] justify-center pointer-events-none px-4 sm:px-6 transition-all duration-300 ease-out",
            isVisible || pathname === "/events"
              ? "translate-y-0 opacity-100"
              : "-translate-y-24 opacity-0 pointer-events-none",
          )}
        >
          <div
            data-tone={tone}
            className="root-topnav pointer-events-auto"
            style={{ "--root-nav-tabs": desktopCenterItems.length } as CSSProperties}
          >
            <Link href="/events" title="root" aria-label="root, inicio" className="root-topnav__logo">
              <RootLogo size={24} />
            </Link>

            <nav
              aria-label="Navegación principal"
              className="root-topnav__tabs"
              data-moving={isDesktopPillMoving ? "" : undefined}
              data-choosing={desktopPendingIndex !== null ? "" : undefined}
              data-idle={desktopShownIndex < 0 ? "" : undefined}
              style={{ "--i": desktopPillIndex } as CSSProperties}
            >
              <div className="root-nav__pill" aria-hidden="true" />
              {desktopCenterItems.map((item, index) => {
                const isActive = index === desktopActiveIndex;
                const isHighlighted = index === desktopShownIndex;
                const Glyph = isHighlighted ? item.IconFill : item.Icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch
                    aria-current={isActive ? "page" : undefined}
                    data-drag-target={isHighlighted && desktopPendingIndex !== null ? "" : undefined}
                    onPointerDown={(event) => {
                      // Solo el clic principal sin teclas: Cmd/Ctrl/Shift abren en otra pestaña y la píldora no se mueve.
                      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      if (index !== desktopActiveIndex) setDesktopPendingIndex(index);
                    }}
                    onClick={(event) => {
                      if (!isActive || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                      event.preventDefault();
                      backToTop();
                    }}
                    className="root-topnav__item"
                  >
                    <Glyph aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Lado derecho: mensajes, búsqueda y perfil / acceso */}
            <div className="root-topnav__actions">
              {user && (
                <Link
                  href="/chat"
                  aria-label="Mensajes"
                  title="Mensajes"
                  aria-current={pathname.startsWith("/chat") ? "page" : undefined}
                  className="root-topnav__btn"
                  {...eventsActionProps}
                >
                  <MessageSquare aria-hidden="true" />
                </Link>
              )}
              <Link href="/search" aria-label="Buscar" title="Buscar" className="root-topnav__btn" {...eventsActionProps}>
                <Search aria-hidden="true" />
              </Link>
              {user ? (
                <Link
                  href={`/profile/${user.username || ""}`}
                  title={user.username ? `Mi perfil (@${user.username})` : "Mi perfil"}
                  aria-label="Mi perfil"
                  aria-current={isProfileActive ? "page" : undefined}
                  className="root-topnav__chip"
                >
                  {user.avatarUrl ? (
                    <Avatar
                      src={user.avatarUrl}
                      fallback={user.username || "Usuario"}
                      className="root-topnav__avatar object-cover"
                    />
                  ) : (
                    <span className="root-topnav__avatar root-topnav__avatar--letter" aria-hidden="true">
                      {user.username ? user.username.charAt(0).toUpperCase() : <User className="size-3" />}
                    </span>
                  )}
                  <span className="root-topnav__chip-label">{user.username ? `@${user.username}` : "Perfil"}</span>
                </Link>
              ) : (
                <Link href="/login" className="root-topnav__login">
                  <PersonCircleIcon aria-hidden="true" />
                  <span>Ingresar</span>
                </Link>
              )}
            </div>
            <div className="root-nav__rim" aria-hidden="true" />
          </div>
        </header>
      )}

      {/* 2. Barra inferior mobile: cápsula de vidrio (root-nav.css). Iconos de línea; la activa va rellena, en lima y
          con la píldora de selección detrás. */}
      <nav
        ref={navRef}
        aria-label="Navegación principal"
        inert={hideOnMobile}
        aria-hidden={hideOnMobile || undefined}
        data-hidden={hideOnMobile ? "" : undefined}
        // Como Instagram: al scrollear hacia abajo se achica (solo íconos, centrada); al subir vuelve a su tamaño.
        data-compact={!isVisible ? "" : undefined}
        data-idle={activeMobileIndex < 0 && !drag ? "" : undefined}
        data-dragging={drag ? "" : undefined}
        data-choosing={drag || pendingIndex !== null ? "" : undefined}
        // El gesto lateral entre pestañas (TabSwipe) no tiene que dispararse al arrastrar la píldora.
        data-no-swipe=""
        data-tone={tone}
        className="root-nav"
        style={{ "--root-nav-tabs": tabCount } as CSSProperties}
        {...dragHandlers}
      >
        {/* Burbuja en 3 piezas (tapa, centro, tapa) por piel: useTabBubble las mueve solo con transform, así al
            estirarse las puntas siguen redondas. La negra va debajo de los íconos; el vidrio y su borde, encima. */}
        <BubbleSkin kind="dark" />
        <div className="root-nav__shadow" aria-hidden="true" />
        {visibleMobileItems.map((item, index) => {
          const isActive = index === activeMobileIndex;
          // Mientras se arrastra, se marca la pestaña que quedaría elegida al soltar.
          const isHighlighted = drag ? index === drag.index : pendingIndex !== null ? index === pendingIndex : isActive;

          return (
            // Precarga completa (no solo hasta loading.tsx): así cambiar de pestaña, tocando o deslizando, no espera al
            // servidor. Perfil es una ruta dinámica y sin esto siempre iba a buscarla al tocar.
            <Link
              key={item.label}
              prefetch
              draggable={false}
              data-drag-target={isHighlighted && (drag || pendingIndex !== null) ? "" : undefined}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              onClick={(event) => {
                // El toque ya lo resuelve useTabDrag al soltar; esto queda para el click con mouse o teclado.
                if (isActive) {
                  event.preventDefault();
                  backToTop();
                  return;
                }
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                openTab(index);
              }}
              className="root-nav__item"
            >
              {/* Blanco de línea y lima relleno, uno encima del otro: la burbuja cruza sus opacidades. */}
              <span className="root-nav__glyph" aria-hidden="true">
                <item.Icon data-tint-off="" />
                <item.IconFill data-tint-on="" />
              </span>
              <span className="root-nav__label">
                <span data-tint-off="">{item.label}</span>
                <span data-tint-on="" aria-hidden="true">
                  {item.label}
                </span>
              </span>
            </Link>
          );
        })}
        <BubbleSkin kind="fill" />
        <BubbleSkin kind="edge" />
        <div className="root-nav__rim" aria-hidden="true" />
      </nav>

      <QuickActionMenu
        isOpen={isMenuOpen}
        onClose={() => {}}
      />
    </>
  );
}

/** Una piel de la burbuja: tapa izquierda, centro y tapa derecha (ver root-nav.css y useTabBubble). */
function BubbleSkin({ kind }: { kind: "dark" | "fill" | "edge" }) {
  return (
    <div className={`root-nav__skin root-nav__skin--${kind}`} data-skin={kind} aria-hidden="true">
      <span className="root-nav__cap" />
      <span className="root-nav__mid" />
      <span className="root-nav__cap root-nav__cap--end" />
    </div>
  );
}
