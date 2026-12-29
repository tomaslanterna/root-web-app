"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { isTabScreenReady, preloadTabScreens, type TabPreview } from "@/components/TabPreviews";
import { isShown, isSwipeBlocked } from "@/hooks/useHorizontalSwipe";
import { swipeIntent, swipeThreshold } from "@/lib/horizontalSwipe";
import { markTabSwitch, setNavDirection } from "@/lib/navDirection";
import {
  dragVelocity,
  emitTabSlide,
  setTabSliding,
  pageOffsets,
  registerTabSlider,
  settleDuration,
  shouldComplete,
} from "@/lib/tabPager";

type Step = 1 | -1;

interface Slide {
  href: string;
  step: Step;
  from: HTMLElement;
  to: HTMLElement;
  /** Ancestro que Next dejó con display: none (pantalla guardada). Null si `to` es una vista previa propia. */
  hiddenRoot: HTMLElement | null;
  width: number;
  /** Scroll de la ventana en la pantalla que se va y en la que llega. */
  fromY: number;
  toY: number;
  /** drag: la mueve el dedo; settle: termina sola; commit: esperando a que Next cambie la ruta; hold: la ruta ya cambió
   * y la vista previa tapa la pantalla real hasta que tenga sus datos. */
  phase: "drag" | "settle" | "commit" | "hold";
  /** El toque en la barra ya mueve la burbuja por su cuenta. */
  tap: boolean;
}

const EASE = "cubic-bezier(0.22, 0.8, 0.26, 1)";
/** Desde acá es escritorio o tablet: las pestañas cambian al instante. */
const WIDE_PX = 768;
/** Si Next no llega a cambiar la ruta (sin red), se vuelve a la pantalla de antes. */
const COMMIT_TIMEOUT_MS = 6000;
/** Lo máximo que la vista previa tapa la pantalla real mientras esta carga. */
const HOLD_MAX_MS = 2500;
/** Quieta en una pestaña este tiempo, se arman las de los costados. */
const PREPARE_AFTER_MS = 400;
/** Lo máximo que se espera a que el teléfono decodifique las imágenes de la pantalla real antes de destaparla. */
const DECODE_MAX_MS = 150;
/** Los bordes son del gesto de volver del navegador o de Android; en la app de iPhone no hay uno y el gesto arranca ahí. */
const EDGE_PX = 24;
const SKELETON = ".animate-pulse, .animate-spin";
/** Filas que se deslizan hacia la izquierda para hacer algo (`SwipeActionRow`): ese lado es suyo, el otro cambia de pestaña. */
const SWIPE_LEFT = "[data-swipe-left]";
/** Donde el gesto no empieza: campos, sliders y la propia barra. */
const NO_SWIPE = 'input,textarea,select,nav,[contenteditable="true"],[data-no-swipe],[role="slider"]';

const pageRoot = () => document.querySelector<HTMLElement>("[data-page-root]");
const screensOf = (href: string) =>
  Array.from(pageRoot()?.querySelectorAll<HTMLElement>("[data-tab-screen]") ?? []).filter((el) => el.dataset.tabScreen === href);
const previewOf = (href: string) =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-tab-preview]")).find((el) => el.dataset.tabPreview === href) ?? null;

/** Pantalla que Next guarda oculta, con el ancestro que la oculta. Si la oculta más de uno (por ejemplo, Eventos quedó
 * en el detalle de un evento), no sirve: mostrarla traería también la otra. */
function keptScreen(href: string): { el: HTMLElement; hiddenRoot: HTMLElement } | null {
  const root = pageRoot();
  for (const el of screensOf(href)) {
    const hidden: HTMLElement[] = [];
    for (let node: HTMLElement | null = el; node && node !== root; node = node.parentElement) {
      if (node.style.display === "none") hidden.push(node);
    }
    if (hidden.length === 1) return { el, hiddenRoot: hidden[0] };
  }
  return null;
}

/** Deja la pantalla como una placa del tamaño del teléfono, mostrando lo mismo que se veía con ese scroll. No toca
 * `display`: ese lo maneja React en las pantallas guardadas, y puede estar en este mismo elemento. */
function freeze(el: HTMLElement, left: number, width: number, scrollY: number) {
  Object.assign(el.style, {
    position: "fixed",
    top: "0px",
    left: `${left}px`,
    width: `${width}px`,
    height: `${window.innerHeight}px`,
    overflow: "hidden",
    zIndex: "2",
    borderRadius: "var(--root-page-radius)",
    willChange: "transform",
  });
  el.scrollTop = scrollY;
  // Con transform, lo `fixed` de adentro pasa a ser relativo a la placa y se corre con su scroll: se compensa.
  el.querySelectorAll<HTMLElement>("[data-viewport-fixed]").forEach((node) => {
    // Sin transición: con `transition-all` (el "+" de Perfil) el botón se deslizaba a su lugar en vez de estar ahí.
    node.style.transition = "none";
    node.style.translate = `0 ${el.scrollTop}px`;
  });
}

function unfreeze(el: HTMLElement) {
  for (const name of ["position", "top", "left", "width", "height", "overflow", "z-index", "border-radius", "will-change", "transform", "transition"]) {
    el.style.removeProperty(name);
  }
  el.querySelectorAll<HTMLElement>("[data-viewport-fixed]").forEach((node) => {
    node.style.removeProperty("translate");
    void node.offsetWidth;
    node.style.removeProperty("transition");
  });
}

/** Las entradas (`animate-fade-in`, `tab-panel-in`) arrancan de nuevo cada vez que una pantalla oculta se muestra: al
 * deslizar se veía el contenido apareciendo de a poco. Se dan por terminadas; las que no terminan nunca siguen. */
function finishEntrances(el: HTMLElement) {
  for (const animation of el.getAnimations({ subtree: true })) {
    if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
  }
}

/** Imágenes de esa pantalla que se están viendo. */
const shownImages = (el: HTMLElement) =>
  Array.from(el.querySelectorAll("img")).filter((image) => {
    const box = image.getBoundingClientRect();
    return box.width > 0 && box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth;
  });

function scrollPage(top: number) {
  if (Math.abs(window.scrollY - top) > 1) window.scrollTo({ top, behavior: "instant" });
}

function place(slide: Slide, drag: number) {
  const { from, to, progress } = pageOffsets(drag, slide.width, slide.step);
  slide.from.style.transform = `translate3d(${from}px, 0, 0)`;
  slide.to.style.transform = `translate3d(${to}px, 0, 0)`;
  return progress;
}

/**
 * Pasar de pestaña como en Instagram: la pantalla de al lado entra pegada a la actual, siguiendo el dedo, y al soltar
 * termina de llegar o vuelve. Tocar una pestaña en la barra hace el mismo movimiento (`slideToTab`).
 *
 * No usa View Transitions (congelaban la app en iPhone, dic 2026): mueve las dos pantallas reales solo con `transform`,
 * sin pasar por React en cada cuadro. La de al lado es la que Next guarda oculta con <Activity> o, si no está, una vista
 * previa (`TabPreviews`). La ruta cambia recién cuando la pantalla llegó: si se suelta antes, no pasó nada.
 */
export function useTabPager(tabs: string[], current: number) {
  const router = useRouter();
  const [previews, setPreviews] = useState<TabPreview[]>([]);
  const backdropRef = useRef<HTMLDivElement>(null);
  const slide = useRef<Slide | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const holdFrame = useRef(0);
  const queued = useRef<{ href: string; step: Step } | null>(null);
  /** Dónde quedó el scroll de cada pestaña, para volver a encontrarla igual. */
  const scrolls = useRef(new Map<string, number>());
  const nav = useRef({ tabs, current });
  useLayoutEffect(() => {
    nav.current = { tabs, current };
  });
  const href = current >= 0 ? tabs[current] : null;
  const tabsKey = tabs.join(" ");

  const stopTimers = () => {
    clearTimeout(timer.current);
    cancelAnimationFrame(holdFrame.current);
  };

  /** Saca lo que se le puso a la página. `arrived`: la ruta ya es la nueva. */
  const clear = useCallback((arrived: boolean) => {
    const active = slide.current;
    if (!active) return;
    stopTimers();
    slide.current = null;
    setTabSliding(false);
    if (backdropRef.current) backdropRef.current.style.display = "none";
    pageRoot()?.style.removeProperty("min-height");
    unfreeze(active.from);
    unfreeze(active.to);
    if (active.hiddenRoot) {
      if (!arrived) active.hiddenRoot.style.setProperty("display", "none", "important");
    } else {
      active.to.style.display = "none";
      setPreviews((list) =>
        arrived
          ? list.filter((item) => item.href !== active.href)
          : list.map((item) => (item.href === active.href ? { ...item, active: false } : item)),
      );
    }
  }, []);

  const cancel = useCallback(() => {
    const active = slide.current;
    if (!active) return;
    clear(false);
    scrollPage(active.fromY);
  }, [clear]);

  const begin = useCallback((target: string, step: Step, tap: boolean): Slide | null => {
    const { tabs: list, current: index } = nav.current;
    const from = index >= 0 ? screensOf(list[index]).find(isShown) : undefined;
    const root = pageRoot();
    if (!from || !root || window.innerWidth >= WIDE_PX) return null;

    let kept = keptScreen(target);
    let to = kept?.el ?? null;
    if (!to) {
      kept = null;
      // Sin su código todavía no hay nada para mostrar: entraría una pantalla negra. Se cambia al instante.
      if (!isTabScreenReady(target)) {
        void preloadTabScreens([target]);
        return null;
      }
      const show = (active: boolean) =>
        flushSync(() => setPreviews((items) => [...items.filter((item) => item.href !== target), { href: target, active }]));
      if (!previewOf(target)) show(false);
      to = previewOf(target);
      if (!to) return null;
      // A la vista antes de prender sus efectos: los que miden alturas necesitan que ocupe lugar.
      to.style.display = "block";
      freeze(to, 0, root.clientWidth, 0);
      // Con sus efectos andando: empieza a pedir los datos mientras entra.
      show(true);
    }

    const box = from.getBoundingClientRect();
    const fromY = window.scrollY;
    const toY = scrolls.current.get(target) ?? 0;
    scrolls.current.set(list[index], fromY);
    // La página conserva su alto mientras las pantallas están sueltas: así el scroll de la ventana no se pierde.
    // Y alcanza para el de la que llega, que se pone antes de que la página tenga su alto (ver `settle`).
    root.style.minHeight = `${Math.max(document.documentElement.scrollHeight, toY + window.innerHeight)}px`;
    if (kept) kept.hiddenRoot.style.display = "";
    freeze(from, box.left, box.width, fromY);
    freeze(to, box.left, box.width, toY);
    finishEntrances(to);
    // Lo que depende del scroll (los destacados que se achican) se acomoda al de la vista previa.
    if (!kept && to.scrollTop > 0) window.dispatchEvent(new Event("scroll"));
    if (backdropRef.current) backdropRef.current.style.display = "block";
    const next: Slide = {
      href: target,
      step,
      from,
      to,
      hiddenRoot: kept?.hiddenRoot ?? null,
      width: box.width,
      fromY,
      toY: to.scrollTop,
      phase: "drag",
      tap,
    };
    slide.current = next;
    setTabSliding(true);
    place(next, 0);
    return next;
  }, []);

  const settle = useCallback(
    (complete: boolean, drag: number, velocity: number) => {
      const active = slide.current;
      if (!active) return;
      const { tabs: list, current: index } = nav.current;
      active.phase = "settle";
      const total = Math.abs(pageOffsets(0, active.width, active.step).to);
      const duration = active.tap ? 340 : settleDuration(complete ? total - drag : drag, velocity);
      const transition = `transform ${duration}ms ${EASE}`;
      active.from.style.transition = transition;
      active.to.style.transition = transition;
      place(active, complete ? total : 0);
      // El scroll de la pestaña que llega se pone acá, con las dos pantallas sueltas y moviéndose, y no al llegar. En
      // iOS, un scrollTo en el mismo cuadro en que cambia el alto de la página deja a WebKit creyendo un rato que se ve
      // el scroll viejo: no dibuja lo que quedó "afuera" y desaparecían el encabezado, los botones y las primeras fotos
      // (WebKit 310087). Lo que se está animando lo dibuja siempre.
      if (complete) scrollPage(active.toY);
      if (!active.tap) {
        emitTabSlide({ type: "end", index: complete ? list.indexOf(active.href) : index, changed: complete });
      }
      timer.current = setTimeout(() => {
        if (!complete) {
          cancel();
          return;
        }
        active.phase = "commit";
        setNavDirection(active.step === 1 ? "forward" : "back");
        // La pantalla ya entró: PageTransition no anima encima.
        markTabSwitch();
        router.push(active.href, { scroll: false });
        timer.current = setTimeout(cancel, COMMIT_TIMEOUT_MS);
      }, duration + 16);
    },
    [cancel, router],
  );

  const slideTo = useCallback(
    (target: string, step: Step): boolean => {
      const { tabs: list, current: index } = nav.current;
      if (index < 0 || !list.includes(target)) return false;
      if (window.innerWidth >= WIDE_PX || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
      if (slide.current?.phase === "hold") clear(true);
      if (slide.current) {
        // Todavía está llegando a otra: al terminar sigue para la que se tocó.
        queued.current = { href: target, step };
        return true;
      }
      const active = begin(target, step, true);
      if (!active) return false;
      // Que el navegador tome la posición de partida antes de animar.
      void active.to.offsetWidth;
      settle(true, 0, 0);
      return true;
    },
    [begin, clear, settle],
  );

  useEffect(() => registerTabSlider(slideTo), [slideTo]);

  // La ruta cambió (antes de pintar): la pantalla nueva ya es la de Next, en su scroll, y se suelta todo en el mismo cuadro.
  const shownHref = useRef(href);
  useLayoutEffect(() => {
    if (shownHref.current === href) return;
    shownHref.current = href;
    const active = slide.current;
    if (!active) return;
    if (active.href !== href || active.hiddenRoot) {
      const arrived = active.href === href;
      clear(arrived);
      if (arrived) scrollPage(active.toY);
      return;
    }
    // Vista previa: tapa a la pantalla real hasta que esta tenga lo mismo para mostrar.
    stopTimers();
    active.phase = "hold";
    active.to.style.borderRadius = "0px";
    active.to.style.pointerEvents = "none";
    unfreeze(active.from);
    // El alto de la página se suelta recién al destapar (`clear`): si se achica acá, el scroll se pierde.
    if (backdropRef.current) backdropRef.current.style.display = "none";
    const restoreScroll = () => scrollPage(active.toY);
    restoreScroll();
    const uncover = () => {
      if (slide.current !== active) return;
      const real = screensOf(active.href).find(isShown);
      if (real) finishEntrances(real);
      clear(true);
    };
    const since = performance.now();
    const check = () => {
      const real = screensOf(active.href).find(isShown);
      if (performance.now() - since > HOLD_MAX_MS) return uncover();
      if (real && (!real.querySelector(SKELETON) || active.to.querySelector(SKELETON))) {
        restoreScroll();
        const images = shownImages(real);
        if (images.every((image) => image.complete)) {
          // Ya bajaron (son las mismas de la vista previa), pero sin decodificar se verían en blanco un cuadro.
          const decoded = Promise.all(images.map((image) => image.decode().catch(() => undefined)));
          void Promise.race([decoded, new Promise((resolve) => setTimeout(resolve, DECODE_MAX_MS))]).then(uncover);
          return;
        }
      }
      holdFrame.current = requestAnimationFrame(check);
    };
    // Dos cuadros: los efectos de la pantalla real tienen que haber corrido para que muestre su esqueleto o sus datos.
    holdFrame.current = requestAnimationFrame(() => (holdFrame.current = requestAnimationFrame(check)));
  }, [href, clear]);

  // Un toque en otra pestaña mientras llegaba a la anterior.
  useEffect(() => {
    const next = queued.current;
    queued.current = null;
    if (!next || !href || next.href === href) return;
    emitTabSlide({ type: "end", index: nav.current.tabs.indexOf(next.href), changed: true });
    if (!slideTo(next.href, next.step)) router.push(next.href);
  }, [href, router, slideTo]);

  // Quieta en una pestaña, se arman las de los costados que falten, para que el gesto no espere a nada.
  useEffect(() => {
    if (!href) return;
    let active = true;
    let prepare: ReturnType<typeof setTimeout>;
    const run = () => {
      if (window.innerWidth >= WIDE_PX) return;
      if (slide.current) {
        prepare = setTimeout(run, PREPARE_AFTER_MS);
        return;
      }
      const { tabs: list, current: index } = nav.current;
      // El código de todas, una sola vez: así el gesto tiene qué mostrar aunque se deslice apenas se llega.
      if (!list.every(isTabScreenReady)) {
        void preloadTabScreens(list).then(() => {
          if (active && list.every(isTabScreenReady)) run();
        });
        return;
      }
      const missing = [list[index - 1], list[index + 1]].filter((tab): tab is string => !!tab && !keptScreen(tab));
      setPreviews((items) => {
        const kept = items.filter((item) => missing.includes(item.href));
        return missing.map((tab) => kept.find((item) => item.href === tab) ?? { href: tab, active: false });
      });
    };
    prepare = setTimeout(run, PREPARE_AFTER_MS);
    return () => {
      active = false;
      clearTimeout(prepare);
    };
  }, [href, tabsKey]);

  // El gesto. Pasivo: no frena el scroll vertical, y `touch-action: pan-y` (TabScreen) evita que el navegador se quede
  // con el horizontal. Mientras el dedo mueve las pantallas, un scroll de la página no se ve: están sueltas.
  // Se escucha una sola vez, sin depender de la pestaña: un gesto que empieza mientras la anterior termina de llegar
  // sigue siendo el mismo después del cambio de ruta.
  useEffect(() => {
    const node = document.body;
    let start: { x: number; y: number; target: Element | null; checked: boolean } | null = null;
    let samples: { x: number; t: number }[] = [];
    let drag = 0;
    let lastX = 0;
    let frame = 0;
    let suppressClick = false;
    /** Acá no se anima (tablet, o la pantalla todavía no está armada): al soltar cambia de pestaña al instante. */
    let instant: { href: string; step: Step; dx: number } | null = null;
    const edges = Capacitor.getPlatform() === "ios";
    /** Nodo donde empezó el toque. El navegador le manda ahí todo el gesto aunque React lo saque de la página en el medio
     * (un esqueleto que pasa a tener datos): escuchando en <body> se perdía el final y las pantallas quedaban a mitad. */
    let touched: EventTarget | null = null;

    const release = () => {
      touched?.removeEventListener("touchmove", onMove as EventListener);
      touched?.removeEventListener("touchend", onEnd as EventListener);
      touched?.removeEventListener("touchcancel", onCancel as EventListener);
      touched = null;
    };
    const paint = () => {
      frame = 0;
      const active = slide.current;
      if (active?.phase !== "drag") return;
      const progress = place(active, drag);
      emitTabSlide({ type: "move", position: nav.current.current + active.step * progress });
    };
    const onStart = (event: TouchEvent) => {
      suppressClick = false;
      if (slide.current?.phase === "drag") return;
      // Ya llegó y se quiere usar: la vista previa no scrollea, se destapa la pantalla real.
      if (slide.current?.phase === "hold") clear(true);
      start = null;
      if (event.touches.length !== 1 || nav.current.current < 0) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(NO_SWIPE)) return;
      const touch = event.touches[0];
      if (!edges && (touch.clientX < EDGE_PX || touch.clientX > window.innerWidth - EDGE_PX)) return;
      instant = null;
      start = { x: touch.clientX, y: touch.clientY, target, checked: false };
      samples = [];
      release();
      touched = event.target;
      touched?.addEventListener("touchmove", onMove as EventListener, { passive: true });
      touched?.addEventListener("touchend", onEnd as EventListener);
      touched?.addEventListener("touchcancel", onCancel as EventListener);
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const touch = event.touches[0];
      const now = event.timeStamp;
      if (slide.current?.phase !== "drag") {
        if (event.touches.length !== 1) {
          start = null;
          return;
        }
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        const step: Step = dx < 0 ? 1 : -1;
        if (!start.checked) {
          const intent = swipeIntent(dx, dy, dx < 0 ? -1 : 1);
          if (intent === "pending") return;
          if (intent === "cancel" || (step === 1 && start.target?.closest(SWIPE_LEFT)) || isSwipeBlocked(node, start.target)) {
            start = null;
            return;
          }
          start.checked = true;
        }
        if (slide.current?.phase === "hold") clear(true);
        // Todavía está terminando de llegar la anterior: el gesto arranca apenas termine, desde donde esté el dedo.
        if (slide.current) {
          start.x = touch.clientX;
          samples.push({ x: touch.clientX, t: now });
          return;
        }
        const { tabs: list, current: index } = nav.current;
        const target = list[index + step];
        if (Math.abs(dx) < 1) return;
        if (!target) {
          start = null;
          return;
        }
        if (instant || !begin(target, step, false)) {
          instant = { href: target, step, dx };
          return;
        }
        // Desde acá se cuenta el recorrido: si no, la pantalla pega un salto con lo que tardó en decidirse.
        start.x = touch.clientX;
      }
      event.stopPropagation();
      const active = slide.current;
      if (!active) return;
      lastX = touch.clientX;
      samples.push({ x: lastX, t: now });
      if (samples.length > 12) samples.shift();
      drag = Math.max(0, -active.step * (lastX - start.x));
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const finish = (event: TouchEvent, aborted: boolean) => {
      release();
      const active = slide.current;
      const checked = start?.checked ?? false;
      start = null;
      if (!checked) return;
      if (!active) {
        if (!instant || aborted || Math.abs(instant.dx) < swipeThreshold(window.innerWidth)) return;
        suppressClick = true;
        setNavDirection(instant.step === 1 ? "forward" : "back");
        markTabSwitch();
        router.push(instant.href);
        return;
      }
      if (active.phase !== "drag") {
        // Un tirón entero mientras la anterior todavía llegaba (deslizar rápido varias seguidas): sigue con la próxima.
        const { tabs: list } = nav.current;
        const speed = dragVelocity(samples, event.timeStamp, 1);
        const step: Step = speed > 0 ? 1 : -1;
        const next = list[list.indexOf(active.href) + step];
        if (!aborted && next && shouldComplete(0, Math.abs(speed))) queued.current = { href: next, step };
        suppressClick = true;
        return;
      }
      cancelAnimationFrame(frame);
      frame = 0;
      suppressClick = true;
      place(active, drag);
      void active.to.offsetWidth;
      const velocity = dragVelocity(samples, event.timeStamp, active.step);
      const { progress } = pageOffsets(drag, active.width, active.step);
      settle(!aborted && shouldComplete(progress, velocity), drag, velocity);
    };
    const onEnd = (event: TouchEvent) => finish(event, false);
    const onCancel = (event: TouchEvent) => finish(event, true);
    const onClick = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    };
    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("click", onClick, true);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener("touchstart", onStart);
      release();
      node.removeEventListener("click", onClick, true);
    };
  }, [begin, clear, router, settle]);

  useEffect(() => () => stopTimers(), []);

  return { previews, backdropRef };
}
