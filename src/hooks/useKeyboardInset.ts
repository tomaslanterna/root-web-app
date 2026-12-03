"use client";

import { useEffect, useState } from "react";

/**
 * Cuánto tapa el teclado (px) desde abajo de la pantalla, mientras `active`.
 * En iOS (Safari y la app) el teclado no achica la ventana: se pone encima. Una hoja `fixed` pegada abajo
 * queda detrás del teclado y lo que se escribe no se ve. Con este valor la hoja se sube por encima.
 * Se calcula con `visualViewport` (la parte visible de la página); en desktop y Android da 0 casi siempre.
 */
export function useKeyboardInset(active = true) {
  const [inset, setInset] = useState(0);

  useEffect(() => {
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !viewport) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      // Menos de 60 px no es un teclado (barras del navegador que aparecen y desaparecen).
      setInset(covered > 60 ? Math.round(covered) : 0);
    };
    const frame = requestAnimationFrame(update);
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frame);
      setInset(0);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);

  return active ? inset : 0;
}
