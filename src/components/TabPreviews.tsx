"use client";

import { Activity, lazy, Suspense, type ComponentType } from "react";

/**
 * Pantallas de pestañas que todavía no están armadas en la página (nunca se abrieron, o Next las descartó: guarda 3).
 * Para que el gesto muestre la pantalla de verdad y no un hueco, se arman acá, ocultas y sin efectos (<Activity> no
 * corre efectos ni pide datos), y empiezan a cargar sus datos recién cuando el dedo las trae.
 */
const SCREENS: Record<string, ComponentType> = {
  "/events": lazy(() => import("@/app/events/page")),
  "/communities": lazy(() => import("@/app/communities/page")),
  "/match": lazy(() => import("@/app/match/page")),
  "/transfers": lazy(() => import("@/app/transfers/page")),
  "/login": lazy(() => import("@/app/login/page")),
  "/profile": lazy(() => import("@/app/profile/[username]/page")),
};

const screenFor = (href: string) => SCREENS[href.startsWith("/profile/") ? "/profile" : href];

export interface TabPreview {
  href: string;
  /** A la vista (o por estarlo): corren sus efectos. */
  active: boolean;
}

export function TabPreviews({ previews }: { previews: TabPreview[] }) {
  return previews.map(({ href, active }) => {
    const Screen = screenFor(href);
    if (!Screen) return null;
    return (
      // Lo muestra y lo mueve useTabPager escribiendo estilos.
      <div key={href} data-tab-preview={href} style={{ display: "none" }} className="bg-bg text-ink">
        <Activity mode={active ? "visible" : "hidden"}>
          <Suspense fallback={null}>
            <Screen />
          </Suspense>
        </Activity>
      </div>
    );
  });
}
