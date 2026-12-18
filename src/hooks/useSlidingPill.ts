import { useEffect, useState } from "react";

// Lo que dura el estiramiento de la píldora al despegar (el CSS lo anima en --root-dur-stretch).
const PILL_STRETCH_MS = 150;

/**
 * Píldora de selección de la cápsula de escritorio (root-nav.css): devuelve en qué pestaña está (`--i`) y si se está
 * estirando (`data-moving`). Se mira el cambio de pestaña y no el clic, así también se mueve con el botón atrás y los
 * links internos. Con `activeIndex` -1 (pantalla sin pestaña) la píldora queda donde estaba.
 * Solo se estira al pasar de una pestaña a otra: al cargar la sesión o al volver desde una pantalla sin pestaña
 * aparece sin estirarse. La barra de abajo usa otra cosa: la burbuja de useTabBubble.
 */
export function useSlidingPill(activeIndex: number) {
  const [pillIndex, setPillIndex] = useState(Math.max(0, activeIndex));
  const [shownActiveIndex, setShownActiveIndex] = useState(activeIndex);
  const [isMoving, setIsMoving] = useState(false);

  if (activeIndex !== shownActiveIndex) {
    setShownActiveIndex(activeIndex);
    if (activeIndex >= 0) {
      if (shownActiveIndex >= 0 && activeIndex !== pillIndex) setIsMoving(true);
      setPillIndex(activeIndex);
    }
  }

  useEffect(() => {
    if (!isMoving) return;
    const timer = setTimeout(() => setIsMoving(false), PILL_STRETCH_MS);
    return () => clearTimeout(timer);
  }, [isMoving]);

  return { pillIndex, isMoving };
}
