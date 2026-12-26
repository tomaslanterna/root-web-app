"use client";

import "./screen-header.css";
import { useEffect, useRef } from "react";
import { headerProgress } from "@/lib/headerScroll";

/**
 * Barra de vidrio del encabezado: aparece en los primeros 40px de scroll. Va como hija directa de un <header> `sticky`
 * con z-index, y le escribe `--header-p` (0 a 1) sin pasar por React; el título grande y el chico salen de esa variable.
 * Desde 768px no hay barra: ahí está la cápsula de arriba.
 */
export function HeaderGlass() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = ref.current;
    const header = bar?.parentElement;
    if (!bar || !header) return;
    let frame = 0;
    let last = -1;
    const update = () => {
      frame = 0;
      // Mientras se pasa de pestaña la pantalla es una placa fija con su propio scroll (useTabPager).
      const screen = header.closest<HTMLElement>("[data-tab-screen]");
      const p = headerProgress(screen?.style.position === "fixed" ? screen.scrollTop : window.scrollY);
      if (p === last) return;
      last = p;
      header.style.setProperty("--header-p", String(p));
      bar.toggleAttribute("data-off", p === 0);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return <div ref={ref} aria-hidden="true" data-off="" className="header-glass" />;
}
