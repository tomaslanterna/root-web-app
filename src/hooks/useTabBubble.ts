import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { bubbleGeometry, createTabMotion, type BubbleFrame, type TabMotion } from "@/lib/tabbarMotion";

/** Alto base de las piezas de la burbuja en el CSS (`.root-nav__cap`, `.root-nav__mid`): se escalan desde acá. */
const PART_H = 48;
/** Relleno lateral de la barra, el mismo que --root-nav-pad. */
const NAV_PAD = 6;
/** Las pieles sólidas (negra y blanca) se solapan medio punto en las uniones; la de bordes no (se vería más brillante). */
const SOLID_OVERLAP = 0.5;

interface Parts {
  skins: { el: HTMLElement; parts: HTMLElement[]; overlap: number; kind: string }[];
  shadow: HTMLElement | null;
  items: { el: HTMLElement; on: HTMLElement[]; off: HTMLElement[] }[];
}

function collect(nav: HTMLElement): Parts {
  const skins = [...nav.querySelectorAll<HTMLElement>("[data-skin]")].map((el) => ({
    el,
    parts: [...el.children] as HTMLElement[],
    overlap: el.dataset.skin === "edge" ? 0 : SOLID_OVERLAP,
    kind: el.dataset.skin ?? "",
  }));
  const items = [...nav.querySelectorAll<HTMLElement>(":scope > .root-nav__item")].map((el) => ({
    el,
    on: [...el.querySelectorAll<HTMLElement>("[data-tint-on]")],
    off: [...el.querySelectorAll<HTMLElement>("[data-tint-off]")],
  }));
  return { skins, shadow: nav.querySelector<HTMLElement>(".root-nav__shadow"), items };
}

/**
 * Opacidad de cada piel según cuánto vidrio tiene la burbuja (ver root-nav.css). Con "reducir transparencia" las dos
 * pieles son opacas (el CSS les pone colores sólidos) y la de bordes no se ve.
 */
function skinOpacity(kind: string, f: BubbleFrame, opaque: boolean) {
  if (kind === "dark") return (opaque ? 1 : 0.6) * (1 - f.glass) * f.fade;
  if (kind === "fill") return (opaque ? 1 : 0.12) * f.glass;
  return f.glass;
}

let opaqueQuery: MediaQueryList | null | undefined;
const opaque = () => {
  if (opaqueQuery === undefined) opaqueQuery = window.matchMedia?.("(prefers-reduced-transparency: reduce)") ?? null;
  return opaqueQuery?.matches ?? false;
};

function paint(parts: Parts, f: BubbleFrame, barH: number) {
  const solid = opaque();
  const h = f.height;
  const s = h / PART_H;
  const capW = h / 2;
  const y = barH / 2 - h / 2;
  for (const skin of parts.skins) {
    const [capL, mid, capR] = skin.parts;
    if (!capL || !mid || !capR) continue;
    const ov = skin.overlap;
    capL.style.transform = `translate3d(${f.left}px, ${y}px, 0) scale(${s})`;
    capR.style.transform = `translate3d(${f.right - capW}px, ${y}px, 0) scale(${s})`;
    const midW = Math.max(0, f.right - f.left - 2 * capW + 2 * ov);
    mid.style.transform = `translate3d(${f.left + capW - ov}px, ${y}px, 0) scale(${midW}, ${s})`;
    skin.el.style.opacity = String(skinOpacity(skin.kind, f, solid));
  }
  if (parts.shadow) {
    // La sombra mide 80 × 48 en el CSS y se escala entera (en una sombra difusa no se nota).
    parts.shadow.style.transform = `translate3d(${f.left}px, ${y}px, 0) scale(${(f.right - f.left) / 80}, ${s})`;
    parts.shadow.style.opacity = String(0.9 * f.glass);
  }
  parts.items.forEach((item, i) => {
    const it = f.items[i];
    if (!it) return;
    item.el.style.transform = it.scale === 1 && it.dx === 0 ? "" : `translate3d(${it.dx}px, 0, 0) scale(${it.scale})`;
    for (const el of item.on) el.style.opacity = String(it.tint);
    for (const el of item.off) el.style.opacity = String(1 - it.tint);
  });
}

function setWillChange(parts: Parts, on: boolean) {
  const value = on ? "transform" : "";
  for (const skin of parts.skins) {
    skin.el.style.willChange = on ? "opacity" : "";
    for (const p of skin.parts) p.style.willChange = value;
  }
  if (parts.shadow) parts.shadow.style.willChange = on ? "transform, opacity" : "";
  for (const item of parts.items) item.el.style.willChange = value;
}

const seconds = () => performance.now() / 1000;

/**
 * Burbuja de selección de la barra de abajo, como la de WhatsApp (src/lib/tabbarMotion.ts). Mira la pestaña elegida
 * (toque, gesto lateral, botón atrás, links) y la anima con un solo requestAnimationFrame que escribe transform y
 * opacity en los nodos de la barra, sin pasar por React. El rAF corre solo mientras algo se mueve.
 *
 * `shownIndex` es la pestaña que se ve elegida (-1 en una pantalla sin pestaña: la burbuja queda donde estaba).
 * Devuelve las acciones del arrastre, que llama useTabDrag con x en pt desde el borde izquierdo de la barra.
 */
export function useTabBubble(navRef: RefObject<HTMLElement | null>, shownIndex: number, count: number, ready: boolean) {
  const motion = useRef<TabMotion | null>(null);
  const parts = useRef<Parts | null>(null);
  const frame = useRef(0);
  const barH = useRef(60);
  const shown = useRef(shownIndex);

  // El cuadro siguiente se pide por la ref: un useCallback no puede nombrarse a sí mismo.
  const loopRef = useRef<() => void>(() => {});
  const loop = useCallback(() => {
    frame.current = 0;
    const m = motion.current;
    const p = parts.current;
    if (!m || !p) return;
    const f = m.frame(seconds());
    paint(p, f, barH.current);
    if (f.settled) {
      setWillChange(p, false);
      return;
    }
    frame.current = requestAnimationFrame(() => loopRef.current());
  }, []);
  useLayoutEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const kick = useCallback(() => {
    const p = parts.current;
    if (!p || frame.current) return;
    setWillChange(p, true);
    frame.current = requestAnimationFrame(loop);
  }, [loop]);

  // Arranque: mide la barra, arma el motor en la pestaña actual y pinta antes del primer cuadro.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!ready || !nav) return;
    parts.current = collect(nav);
    barH.current = nav.offsetHeight || 60;
    const reducedQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!motion.current) {
      motion.current = createTabMotion(bubbleGeometry(nav.offsetWidth, barH.current, count, NAV_PAD), Math.max(0, shown.current), {
        reduced: reducedQuery?.matches ?? false,
      });
    } else {
      motion.current.setGeometry(bubbleGeometry(nav.offsetWidth, barH.current, count, NAV_PAD));
    }
    paint(parts.current, motion.current.frame(seconds()), barH.current);

    // La barra cambia de tamaño al achicarse con el scroll (anima ancho y alto) o al rotar: la burbuja la acompaña.
    const observer = new ResizeObserver(() => {
      if (!motion.current || !parts.current) return;
      barH.current = nav.offsetHeight || barH.current;
      motion.current.setGeometry(bubbleGeometry(nav.offsetWidth, barH.current, count, NAV_PAD));
      paint(parts.current, motion.current.frame(seconds()), barH.current);
      kick();
    });
    observer.observe(nav);
    const onReduced = () => motion.current?.setReduced(reducedQuery?.matches ?? false);
    reducedQuery?.addEventListener?.("change", onReduced);
    return () => {
      observer.disconnect();
      reducedQuery?.removeEventListener?.("change", onReduced);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [navRef, ready, count, kick]);

  // React puede cambiar nodos de la barra (por ejemplo "Ingresar" pasa a "Perfil"): después de cada render se vuelven
  // a buscar las piezas y se repinta el cuadro actual (unas 20 escrituras de estilo, sin layout).
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!ready || !nav || !motion.current) return;
    parts.current = collect(nav);
    if (!frame.current) paint(parts.current, motion.current.frame(seconds()), barH.current);
  });

  // Cambio de pestaña: viaja. Al volver desde una pantalla sin pestaña aparece en su lugar, sin viajar.
  useEffect(() => {
    const previous = shown.current;
    shown.current = shownIndex;
    const m = motion.current;
    if (!m || shownIndex < 0 || shownIndex === previous) return;
    if (previous < 0) m.jump(shownIndex, seconds());
    else m.tap(shownIndex, seconds());
    kick();
  }, [shownIndex, kick]);

  const grab = useCallback(
    (x: number) => {
      motion.current?.grab(x, seconds());
      kick();
    },
    [kick],
  );
  const dragTo = useCallback(
    (x: number) => {
      motion.current?.dragTo(x, seconds());
      kick();
    },
    [kick],
  );
  const release = useCallback(
    (index: number) => {
      const m = motion.current;
      if (!m) return;
      m.release(index < 0 ? Math.max(0, shown.current) : index, seconds());
      kick();
    },
    [kick],
  );

  const slide = useCallback(
    (position: number) => {
      motion.current?.slide(position, seconds());
      kick();
    },
    [kick],
  );
  const slideEnd = useCallback(
    (index: number) => {
      motion.current?.slideEnd(index, seconds());
      kick();
    },
    [kick],
  );

  return { grab, dragTo, release, slide, slideEnd };
}
