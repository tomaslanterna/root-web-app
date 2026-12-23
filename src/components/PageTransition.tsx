"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { clearTabSwitch, isTabSwitchPending, pageEnterAnimation, takePopNavigation } from "@/lib/navDirection";

/**
 * Entrada de la pantalla nueva al cambiar de pantalla: en el teléfono desde la derecha al abrir y desde la izquierda al
 * volver, en escritorio un fundido (`pageEnterAnimation` en lib/navDirection.ts). La barra de navegación está afuera de
 * este contenedor y queda quieta. Los cambios de pestaña se animan aparte (useTabPager, markTabSwitch) y las pantallas que se animan
 * solas (bandeja de mensajes, gesto de volver) lo apagan con skipPageTransition.
 *
 * No es un View Transition: en iPhone, saliendo de la home de eventos, sacar la foto de las dos pantallas dejaba la
 * app congelada al tocar un evento (dic 2026). Esta animación mueve solo la pantalla nueva, ya dibujada.
 *
 * Solo se anima cuando cambia la ruta, no cuando dentro de la misma pantalla aparece contenido que estaba cargando.
 * Corre en un efecto de layout, antes de que se pinte la pantalla nueva, para que no se vea un cuadro en su lugar
 * final antes de entrar.
 */
export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  // Ruta que ya está en pantalla.
  const shownPathname = useRef(pathname);

  useLayoutEffect(() => {
    if (shownPathname.current === pathname) return;
    shownPathname.current = pathname;
    const tabSwitch = isTabSwitchPending();
    clearTabSwitch();
    const animation = pageEnterAnimation({
      tabSwitch,
      back: takePopNavigation(pathname, window.event?.type),
      skipped: document.documentElement.classList.contains("root-swipe-back"),
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      wide: window.matchMedia("(min-width: 768px)").matches,
    });
    if (animation) rootRef.current?.animate(animation.keyframes, animation.options);
  }, [pathname]);

  return (
    <div ref={rootRef} data-page-root className="flex w-full min-w-0 flex-1 flex-col">
      {children}
    </div>
  );
}
