"use client";

import { Activity, type ComponentType } from "react";

/**
 * Pantallas de pestañas que todavía no están armadas en la página (nunca se abrieron, o Next las descartó: guarda 3).
 * Para que el gesto muestre la pantalla de verdad y no un hueco, se arman acá, ocultas y sin efectos (<Activity> no
 * corre efectos ni pide datos), y empiezan a cargar sus datos recién cuando el dedo las trae.
 */
const LOADERS: Record<string, () => Promise<{ default: ComponentType }>> = {
  "/events": () => import("@/app/events/page"),
  "/communities": () => import("@/app/communities/page"),
  "/match": () => import("@/app/match/page"),
  "/transfers": () => import("@/app/transfers/page"),
  "/login": () => import("@/app/login/page"),
  "/profile": () => import("@/app/profile/[username]/page"),
};

/**
 * Las que ya bajaron. No se usa `lazy` + `Suspense`: aunque el código ya esté, React muestra un momento el fallback, y al
 * deslizar apenas se llegaba a una pestaña la de al lado entraba negra (Mathi, 23/12, desde Perfil). Así se dibujan en
 * el mismo momento en que se piden.
 */
const ready = new Map<string, ComponentType>();
const screenKey = (href: string) => (href.startsWith("/profile/") ? "/profile" : href);

export const isTabScreenReady = (href: string) => ready.has(screenKey(href));

/** Baja el código de esas pestañas (queda en memoria; en el teléfono ya lo guarda el service worker). */
export function preloadTabScreens(hrefs: string[]): Promise<unknown> {
  return Promise.all(
    hrefs.map(screenKey).map(async (key) => {
      if (ready.has(key) || !LOADERS[key]) return;
      try {
        ready.set(key, (await LOADERS[key]()).default);
      } catch {
        // Sin red: esa pestaña cambia al instante, sin acompañar el gesto, y se prueba de nuevo más tarde.
      }
    }),
  );
}

export interface TabPreview {
  href: string;
  /** A la vista (o por estarlo): corren sus efectos. */
  active: boolean;
}

export function TabPreviews({ previews }: { previews: TabPreview[] }) {
  return previews.map(({ href, active }) => {
    const Screen = ready.get(screenKey(href));
    if (!Screen) return null;
    return (
      // Lo muestra y lo mueve useTabPager escribiendo estilos.
      <div key={href} data-tab-preview={href} style={{ display: "none" }} className="bg-bg text-ink">
        <Activity mode={active ? "visible" : "hidden"}>
          <Screen />
        </Activity>
      </div>
    );
  });
}
