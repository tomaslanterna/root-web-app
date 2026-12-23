"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { X } from "lucide-react";
import { getOverlayRoot } from "@/components/ui/Modal";
import { FLYER_SIZES } from "@/hooks/useFlyerRatio";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import { loadedFlyerImage } from "@/lib/flyerRatio";
import { cn } from "@/lib/utils";

interface EventFlyerProps {
  src: string;
  title: string;
  /** Ancho / alto del flyer. */
  ratio: number;
  /** No se pudo cargar: queda el fondo liso, sin el ícono roto. */
  failed: boolean;
  onError: () => void;
}

/**
 * El mismo flyer, desenfocado: llena lo que el flyer no ocupa. Si una tarjeta ya cargó el flyer usa esa imagen (no
 * pide nada); si no, una de 64 px.
 */
function FlyerBackdrop({ src, quick, className }: { src: string; quick: string | null; className?: string }) {
  const classes = cn("object-cover scale-125 blur-2xl", className);
  if (quick) return <Image src={quick} alt="" aria-hidden="true" fill unoptimized loading="eager" className={classes} />;
  return <Image src={src} alt="" aria-hidden="true" fill sizes="64px" className={classes} />;
}

/**
 * El flyer que ya cargó la tarjeta del home (`rememberLoadedFlyer`): se ve en el mismo cuadro en que abre el detalle,
 * mientras baja la versión grande, que se dibuja encima apenas llega. Antes el lugar del flyer quedaba vacío hasta
 * entonces (20/12, Mathi: "demora en aparecer la imagen").
 */
function useQuickFlyer(src: string): string | null {
  return useMemo(() => loadedFlyerImage(src), [src]);
}

/**
 * `decoding="sync"`: la imagen ya está descargada, así que se dibuja en el mismo cuadro en que aparece la pantalla. Con
 * `async` (lo de siempre de next/image) WebKit puede pintar primero el marco vacío y la imagen un momento después.
 */
function FlyerQuickImage({ url, fit }: { url: string; fit: "object-contain" | "object-cover" }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <Image
      src={url}
      alt=""
      aria-hidden="true"
      fill
      unoptimized
      loading="eager"
      decoding="sync"
      className={fit}
      onError={() => setFailed(true)}
    />
  );
}

/** El afiche ampliado y difuminado detrás de la portada. Decorativo; estilos en `detail/event-detail.css`. */
export function EventFlyerGlow({ src, className }: { src: string; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("event-glow", className)}>
      <div className="event-glow__image">
        <FlyerColor src={src} />
      </div>
    </div>
  );
}

/** El flyer en chico, solo para dar color detrás de un vidrio (lo difumina quien lo usa). */
export function FlyerColor({ src }: { src: string }) {
  const quick = useQuickFlyer(src);
  return quick ? (
    <Image src={quick} alt="" fill unoptimized loading="eager" className="object-cover" />
  ) : (
    <Image src={src} alt="" fill sizes="64px" className="object-cover" />
  );
}

/**
 * Flyer del detalle en celular y tablet: entero, con su proporción real y sin nada encima. Mide el ancho menos 30px por
 * lado y hasta 400px de alto; si es más alto se achica centrado. Tocarlo lo abre en pantalla completa.
 */
export function EventFlyerHero({ src, title, ratio, failed, onError, className }: EventFlyerProps & { className?: string }) {
  const [open, setOpen] = useState(false);
  const quick = useQuickFlyer(src);
  // Si la foto tardó, el lugar se reservó con una proporción estimada (4:5). Al cargar, el marco toma la forma real
  // adentro de ese lugar: no quedan franjas y lo de abajo no salta.
  const [loaded, setLoaded] = useState<{ src: string; ratio: number } | null>(null);
  const shape = loaded?.src === src ? loaded.ratio : ratio;

  return (
    <div className={cn("px-[30px] pt-[calc(var(--event-top)+52px)] md:pt-5", className)}>
      <div
        className="mx-auto flex w-[min(100%,calc(var(--flyer-r)*400px))] items-center justify-center"
        style={{ "--flyer-r": ratio, aspectRatio: ratio } as CSSProperties}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={failed}
          aria-label={`Ver el flyer de ${title} en pantalla completa`}
          className={cn(
            "relative block overflow-hidden rounded-[22px] bg-[#16161A] shadow-[0_24px_50px_rgba(0,0,0,0.5)] focus-visible:outline-2 focus-visible:outline-accent",
            shape >= ratio ? "w-full" : "h-full",
          )}
          style={{ aspectRatio: shape }}
        >
          {!failed && quick && <FlyerQuickImage url={quick} fit="object-contain" />}
          {!failed && (
            <Image
              src={src}
              alt={`Flyer de ${title}`}
              fill
              loading="eager"
              fetchPriority="high"
              sizes={FLYER_SIZES}
              className="object-contain"
              onLoad={({ currentTarget: image }) => {
                if (image.naturalWidth && image.naturalHeight) setLoaded({ src, ratio: image.naturalWidth / image.naturalHeight });
              }}
              onError={onError}
            />
          )}
          <span aria-hidden="true" className="absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)]" />
        </button>
      </div>
      <FlyerViewer open={open} onClose={() => setOpen(false)} src={src} title={title} />
    </div>
  );
}

/** Flyer del lateral en escritorio: la tarjeta toma su forma y, si es más alto que 4:5, se completa con el desenfoque. */
export function EventFlyerCard({ src, title, ratio, failed, onError }: EventFlyerProps) {
  const [open, setOpen] = useState(false);
  const quick = useQuickFlyer(src);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={failed}
        aria-label={`Ver el flyer de ${title} en pantalla completa`}
        className="relative isolate block w-full overflow-hidden rounded-hero border border-line bg-surface-2 not-disabled:cursor-zoom-in focus-visible:outline-2 focus-visible:outline-accent"
        style={{ aspectRatio: Math.max(ratio, 4 / 5) }}
      >
        {!failed && (
          <>
            <FlyerBackdrop src={src} quick={quick} className="-z-10 opacity-60" />
            {quick && <FlyerQuickImage url={quick} fit="object-contain" />}
            <Image src={src} alt={`Flyer de ${title}`} fill sizes="420px" className="object-contain" onError={onError} />
          </>
        )}
      </button>
      <FlyerViewer open={open} onClose={() => setOpen(false)} src={src} title={title} />
    </>
  );
}

/** Flyer en pantalla completa. Se cierra tocando en cualquier lado, con Escape o con el botón atrás de Android. */
function FlyerViewer({ open, onClose, src, title }: { open: boolean; onClose: () => void; src: string; title: string }) {
  useNativeBackHandler(open, onClose);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      // El único control es Cerrar: el foco no sale del visor.
      if (event.key === "Tab") event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      focused?.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  const root = getOverlayRoot();
  if (!root) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Flyer de ${title}`}
      onClick={onClose}
      className="fixed inset-0 z-[90] bg-black pt-[var(--root-safe-top)] pb-[var(--root-safe-bottom)] motion-safe:animate-fade-in"
    >
      <div className="relative h-full w-full">
        <Image src={src} alt={`Flyer de ${title}`} fill sizes="100vw" className="object-contain" />
      </div>
      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="absolute right-4 top-[calc(0.5rem+var(--root-safe-top))] size-11 rounded-full bg-bg/85 backdrop-blur-md border border-white/10 text-ink flex items-center justify-center focus-visible:outline-2 focus-visible:outline-accent"
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </div>,
    root,
  );
}
