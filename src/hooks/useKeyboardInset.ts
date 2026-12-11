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

export interface KeyboardFrame {
  /** Desde dónde empieza la parte visible, respecto de la ventana (iOS la corre hacia abajo al abrir el teclado). */
  top: number;
  /** Alto de la parte visible: la pantalla menos el teclado. */
  height: number;
}

/**
 * La parte de la pantalla que el teclado deja libre, o `null` si no hay teclado encima.
 * Sirve para una pantalla de chat: en iOS el teclado no achica la ventana y Safari/WKWebView desplaza la página
 * para mostrar la caja de texto, así que el encabezado se va para arriba y los últimos mensajes quedan tapados.
 * Si la pantalla toma este alto y esta posición, queda como en WhatsApp: encabezado fijo, la lista de mensajes
 * se achica y la caja de texto queda pegada arriba del teclado. En Android la ventana ya se achica sola (da `null`).
 */
export function useKeyboardFrame(active = true): KeyboardFrame | null {
  const [frame, setFrame] = useState<KeyboardFrame | null>(null);

  useEffect(() => {
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    if (!active || !viewport) return;
    const update = () => {
      const covered = window.innerHeight - viewport.height - viewport.offsetTop;
      if (covered <= 60) {
        setFrame((previous) => (previous ? null : previous));
        return;
      }
      const next = { top: Math.round(viewport.offsetTop), height: Math.round(viewport.height) };
      setFrame((previous) => (previous && previous.top === next.top && previous.height === next.height ? previous : next));
    };
    const frameId = requestAnimationFrame(update);
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      cancelAnimationFrame(frameId);
      setFrame(null);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [active]);

  return active ? frame : null;
}
