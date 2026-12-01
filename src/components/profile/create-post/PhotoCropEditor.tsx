"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CROP_ASPECTS,
  MAX_ZOOM,
  MIN_ZOOM,
  clampCrop,
  getImageLayout,
  panCrop,
  type CropAspect,
  type CropState,
  type ImageSize,
} from "@/lib/imageCrop";

interface PhotoCropEditorProps {
  src: string;
  image: ImageSize;
  aspect: CropAspect;
  crop: CropState;
  onCropChange: (crop: CropState) => void;
}

interface Pointer {
  x: number;
  y: number;
}

/** Alto máximo del marco: deja lugar para los controles y el pie de foto. */
const MAX_FRAME_HEIGHT_VH = 0.56;

/**
 * Marco de recorte: arrastrar para mover, pellizcar (o la rueda / el control) para hacer zoom.
 * La foto siempre llena el marco.
 */
export function PhotoCropEditor({ src, image, aspect, crop, onCropChange }: PhotoCropEditorProps) {
  const ratio = CROP_ASPECTS[aspect];
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, maxHeight: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const pointers = useRef(new Map<number, Pointer>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  // El estado más nuevo, para los manejadores de gestos.
  const cropRef = useRef(crop);
  useLayoutEffect(() => {
    cropRef.current = crop;
  }, [crop]);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const measure = () => setBox({ width: el.clientWidth, maxHeight: window.innerHeight * MAX_FRAME_HEIGHT_VH });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const frameWidth = Math.min(box.width, box.maxHeight * ratio);
  const frameHeight = frameWidth / ratio;
  const layout = frameWidth > 0 ? getImageLayout(image, ratio, crop, frameWidth) : null;

  // Se actualiza el ref enseguida: varios eventos de gesto pueden llegar antes del próximo render.
  const commit = (next: CropState) => {
    cropRef.current = next;
    onCropChange(next);
  };

  const setZoom = (zoom: number) => commit(clampCrop(image, ratio, { ...cropRef.current, zoom }));

  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) pinch.current = { distance: distance(), zoom: cropRef.current.zoom };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || frameWidth <= 0) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, next);

    if (pointers.current.size >= 2 && pinch.current) {
      const d = distance();
      if (pinch.current.distance > 0) setZoom(pinch.current.zoom * (d / pinch.current.distance));
      return;
    }
    if (pointers.current.size === 1) {
      commit(panCrop(image, ratio, cropRef.current, next.x - prev.x, next.y - prev.y, frameWidth));
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) setIsDragging(false);
  };

  // La rueda del mouse (y el pellizco del trackpad) hace zoom en desktop.
  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002));
      const next = clampCrop(image, ratio, { ...cropRef.current, zoom: cropRef.current.zoom * factor });
      cropRef.current = next;
      onCropChange(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [image, ratio, onCropChange]);

  return (
    <div className="flex flex-col items-center gap-3">
      <div ref={wrapperRef} className="flex w-full justify-center">
        <div
          role="img"
          aria-label="Foto a recortar. Arrastrá para encuadrar y pellizcá para hacer zoom."
          className="relative touch-none select-none overflow-hidden bg-black cursor-grab active:cursor-grabbing"
          style={{ width: frameWidth, height: frameHeight }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onDoubleClick={() => setZoom(crop.zoom > 1.01 ? 1 : 2)}
        >
          {layout && (
            // eslint-disable-next-line @next/next/no-img-element -- URL local (blob) que no pasa por next/image
            <img
              src={src}
              alt=""
              draggable={false}
              className="absolute max-w-none pointer-events-none"
              style={{ left: layout.left, top: layout.top, width: layout.width, height: layout.height }}
            />
          )}

          {/* Cuadrícula de tercios mientras se encuadra, como en Instagram */}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 transition-opacity duration-200",
              isDragging ? "opacity-100" : "opacity-0",
            )}
          >
            <div className="absolute inset-y-0 left-1/3 w-px bg-white/50" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white/50" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white/50" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white/50" />
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/15" />
        </div>
      </div>

      <label className="flex w-full max-w-xs items-center gap-3 px-1 text-ink-3">
        <ZoomIn className="size-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">Zoom</span>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          className="h-11 w-full cursor-pointer accent-[var(--color-accent)]"
        />
      </label>
    </div>
  );
}
