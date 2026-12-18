"use client";

import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { RootMouthLoader } from '@/components/ui/RootMouthLoader';
import { MOUTH_EXIT_MS, MOUTH_MIN_MS } from '@/lib/rootMouth';

interface PullToRefreshProps {
  onRefresh: () => Promise<void>;
  children: React.ReactNode;
  /** Permite arrastrar con el mouse (desktop). Fuera del home se apaga para no pelear con selecciones y sliders. */
  mouse?: boolean;
  /** Apagado: no reacciona a gestos ni escucha nada, pero deja la misma estructura (ver GlobalPullToRefresh). */
  disabled?: boolean;
}

/** true si el toque empezó dentro de algo que ya tiene scroll propio hacia abajo (chat, modal, lista interna). */
function startsInScrolledArea(target: EventTarget | null) {
  let node = target instanceof Element ? target : null;
  while (node && node !== document.body) {
    if (node.scrollTop > 0) return true;
    node = node.parentElement;
  }
  return false;
}

/**
 * Header de la pantalla: el primer <header> fijo o sticky pegado arriba. El ícono sale por debajo de él
 * y, si está dentro del contenido que baja, se lo compensa para que no se mueva. Si el pull to refresh
 * vive dentro de una capa (la bandeja de mensajes abierta sobre el home), se busca el header de esa capa.
 */
function findTopHeader(scope: ParentNode) {
  for (const header of Array.from(scope.querySelectorAll("header"))) {
    const style = getComputedStyle(header);
    if (style.position !== "sticky" && style.position !== "fixed") continue;
    const rect = header.getBoundingClientRect();
    // Se mide sin los desplazamientos del gesto (el del contenido y el que le pone este componente al header).
    const top = rect.top - translateY(header) - translateY(header.closest("[data-ptr-content]"));
    if (rect.height > 0 && top <= 1) return header;
  }
  return null;
}

function translateY(el: Element | null) {
  if (!el) return 0;
  const { transform } = getComputedStyle(el);
  return transform && transform !== "none" ? new DOMMatrixReadOnly(transform).m42 : 0;
}

export function PullToRefresh({ onRefresh, children, mouse = true, disabled = false }: PullToRefreshProps) {
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // Terminó de cargar: la boca se achica y se desvanece mientras el contenido sube.
  const [leaving, setLeaving] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pullActive, setPullActive] = useState(false);
  
  const startY = useRef(0);
  const startX = useRef(0);
  const currentY = useRef(0);
  const isPulling = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const [headerBottom, setHeaderBottom] = useState(0);

  // La capa (dialog) donde vive este pull to refresh, si hay una: tiene su propio scroll, no el de la ventana.
  const layer = () => rootRef.current?.closest<HTMLElement>('[role="dialog"]') ?? null;
  const isAtTop = () => (layer() ? true : window.scrollY <= 0);

  const pullYRef = useRef(0);
  // Si ya se midió el header y se avisó que empezó el gesto: se hace recién cuando el dedo baja, no en cada toque.
  const pullStarted = useRef(false);

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
    // Solo permitir pull si el usuario está hasta arriba del todo
    if (disabled) return;
    if (!('touches' in e) && !mouse) return;
    // Un toque dentro de una capa (dialog) le toca al pull to refresh de esa capa, no al de la pantalla de abajo.
    const dialog = e.target instanceof Element ? e.target.closest('[role="dialog"]') : null;
    if (dialog && !dialog.contains(rootRef.current)) return;
    if (isAtTop() && !startsInScrolledArea(e.target)) {
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      startY.current = clientY;
      startX.current = 'touches' in e ? e.touches[0].clientX : e.clientX;
      isPulling.current = true;
      pullStarted.current = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (!isPulling.current || refreshing) return;
    
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    if (Math.abs(clientX - startX.current) > 12 && Math.abs(clientX - startX.current) > Math.abs(clientY - startY.current)) {
      isPulling.current = false;
      if (pullStarted.current) { pullYRef.current = 0; setPullActive(false); setPullY(0); }
      return;
    }
    currentY.current = clientY;
    
    const diff = currentY.current - startY.current;

    // Solo activamos si el movimiento es hacia abajo
    if (diff > 0 && isAtTop()) {
      if (!pullStarted.current) {
        pullStarted.current = true;
        setPullActive(true);
        setLeaving(false);
        const header = findTopHeader(layer() ?? document);
        setHeaderBottom(header ? header.getBoundingClientRect().bottom : 0);
      }
      // Aplicar fricción (0.4) para que se sienta natural y topar en 80px
      pullYRef.current = Math.min(diff * 0.4, 80);
      setPullY(pullYRef.current);
    }
  };

  const handleTouchEnd = async () => {
    if (!isPulling.current) return;
    isPulling.current = false;
    if (!pullStarted.current) return;
    pullStarted.current = false;
    pullYRef.current = 0;
    setPullActive(false);

    if (pullY >= 60) {
      setRefreshing(true);
      setPullY(60); // Mantener el loader visible
      try {
        // La boca termina de armarse y se ve un momento quieta aunque la recarga sea instantánea.
        await Promise.all([onRefresh(), new Promise((resolve) => setTimeout(resolve, MOUTH_MIN_MS))]);
      } finally {
        setLeaving(true);
        setRefreshing(false);
        setPullY(0);
        if (leaveTimer.current) clearTimeout(leaveTimer.current);
        leaveTimer.current = setTimeout(() => setLeaving(false), MOUTH_EXIT_MS);
      }
    } else {
      // Si no jaló lo suficiente, lo devolvemos a 0 suavemente
      setPullY(0);
    }
  };

  useEffect(() => () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
  }, []);

  // Para frenar el scroll nativo mientras se tira hace falta un touchmove no pasivo en el documento, y con uno así
  // el navegador espera a JavaScript antes de empezar cualquier scroll. Por eso se escucha solo mientras la pantalla
  // está arriba de todo (donde puede empezar un pull), o siempre dentro de una capa, que tiene su propio scroll.
  useEffect(() => {
    if (disabled) return;
    const preventScroll = (e: TouchEvent) => {
      if (isPulling.current && pullYRef.current > 0 && e.cancelable) e.preventDefault();
    };
    const inLayer = !!rootRef.current?.closest('[role="dialog"]');
    let attached = false;
    const sync = () => {
      const want = inLayer || window.scrollY <= 0;
      if (want === attached) return;
      attached = want;
      if (want) document.addEventListener('touchmove', preventScroll, { passive: false });
      else document.removeEventListener('touchmove', preventScroll);
    };
    sync();
    if (!inLayer) window.addEventListener('scroll', sync, { passive: true });
    return () => {
      window.removeEventListener('scroll', sync);
      if (attached) document.removeEventListener('touchmove', preventScroll);
    };
  }, [disabled]);

  // El header que baja con el contenido se corre hacia arriba lo mismo, así queda quieto. Al soltar, la página se
  // vuelve a montar mientras el contenido sigue corrido: el header nuevo se compensa apenas aparece, sin animar,
  // para que no se lo vea un momento más abajo.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const transition = pullActive ? "none" : "transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)";

    const sync = () => {
      const previous = headerRef.current;
      const header = pullY > 0 ? findTopHeader(content) : previous?.isConnected ? previous : null;
      if (previous && previous !== header) {
        previous.style.transition = "";
        previous.style.transform = "";
      }
      headerRef.current = header;
      if (!header) return;
      if (header !== previous) {
        // Recién aparecido: arranca compensando lo que el contenido está corrido ahora mismo (puede estar
        // animándose de 80 a 60 px) y sigue con la misma transición que él.
        header.style.transition = "none";
        header.style.transform = `translateY(${-translateY(content)}px)`;
        void header.offsetHeight;
      }
      header.style.transition = transition;
      header.style.transform = pullY > 0 ? `translateY(${-pullY}px)` : "";
    };
    sync();

    if (pullY <= 0) return;
    const observer = new MutationObserver(() => {
      if (!headerRef.current?.isConnected) sync();
      else if (headerRef.current && findTopHeader(content) !== headerRef.current) sync();
    });
    observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pullY, pullActive]);

  // El ícono asoma desde abajo del header y queda centrado en el hueco que abre el gesto.
  const iconY = Math.min(pullY - 30, (pullY - 30) / 2);

  return (
    <div 
      ref={rootRef}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleTouchStart}
      onMouseMove={handleTouchMove}
      onMouseUp={handleTouchEnd}
      onMouseLeave={handleTouchEnd}
      className="relative w-full h-full"
    >
      {/* La boca de root baja con el gesto, al estilo de Amazon: mientras se tira se dibuja una raya tenue; al soltar se
          llena de derecha a izquierda, se dobla en la boca y queda quieta; al terminar se achica y se va con el
          contenido. No usa cápsula ni spinner circular. */}
      <div
        role="status"
        aria-live="polite"
        aria-label={refreshing ? "Actualizando" : "Deslizá para actualizar"}
        className="pointer-events-none fixed inset-x-0 z-50 h-24 overflow-hidden"
        style={{ top: headerBottom, visibility: pullY > 0 || leaving ? "visible" : "hidden" }}
      >
        <div
          className="flex w-full justify-center"
          style={{
            transform: `translateY(${iconY}px)`,
            opacity: Math.min(1, pullY / 42),
            transition: pullActive ? "none" : "transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s",
          }}
        >
          <RootMouthLoader progress={pullY / 60} active={refreshing} leaving={leaving} width={60} className="drop-shadow-[0_0_10px_rgba(212,255,0,0.3)]" />
        </div>
      </div>

      {/* Contenido principal animado hacia abajo */}
      <div
        ref={contentRef}
        data-ptr-content
        style={{
          // Sin transform en reposo: un transform rompería los position: fixed de la página (headers, modales).
          transform: pullY > 0 ? `translateY(${pullY}px)` : undefined,
          transition: pullActive ? 'none' : 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1)'
        }}
        className="w-full h-full"
      >
        {children}
      </div>
    </div>
  );
}
