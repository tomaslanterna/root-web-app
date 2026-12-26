"use client";

import "./profile-header.css";
import { useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ImageOff, X } from "lucide-react";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import { lockPageScroll } from "@/lib/pageScrollLock";
import { isValidImageUrl } from "@/lib/utils";
import type { Post } from "@/types/posts";

/** Cuánto hay que bajar la foto para que se cierre al soltar. */
const DISMISS_DRAG = 110;

const roundButton =
  "flex size-11 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/70 focus-visible:outline-2 focus-visible:outline-accent";

interface PostViewerProps {
  posts: Post[];
  startIndex: number;
  onClose: () => void;
}

/**
 * Fotos de la grilla a pantalla completa: se pasa de una a otra deslizando (o con las flechas en escritorio) y se cierra
 * con la X, deslizando hacia abajo, con Escape o con el botón atrás. Me gusta, comentarios y el menú ⋯ siguen en la
 * pantalla de la publicación ("Ver publicación").
 */
export function PostViewer({ posts, startIndex, onClose }: PostViewerProps) {
  const [index, setIndex] = useState(startIndex);
  const [drag, setDrag] = useState(0);
  const stripRef = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number; vertical?: boolean } | null>(null);
  const post = posts[Math.min(index, posts.length - 1)];

  useNativeBackHandler(true, onClose);
  useEffect(() => lockPageScroll(), []);

  // Antes de pintar: abre directo en la foto tocada, sin verse pasar las anteriores.
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (strip) strip.scrollLeft = startIndex * strip.clientWidth;
  }, [startIndex]);

  const go = (step: number) => stripRef.current?.scrollBy({ left: step * stripRef.current.clientWidth, behavior: "smooth" });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const dragHandlers = {
    onTouchStart: (event: TouchEvent) => {
      start.current = event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    },
    onTouchMove: (event: TouchEvent) => {
      const from = start.current;
      if (!from) return;
      const dx = event.touches[0].clientX - from.x;
      const dy = event.touches[0].clientY - from.y;
      if (from.vertical === undefined && Math.hypot(dx, dy) > 8) from.vertical = Math.abs(dy) > Math.abs(dx);
      if (from.vertical) setDrag(Math.max(0, dy));
    },
    onTouchEnd: () => {
      start.current = null;
      if (drag > DISMISS_DRAG) onClose();
      else setDrag(0);
    },
    onTouchCancel: () => {
      start.current = null;
      setDrag(0);
    },
  };

  if (!post) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Foto ${index + 1} de ${posts.length}`}
      className="post-viewer fixed inset-0 z-[80] text-white"
      style={{ backgroundColor: `rgba(0, 0, 0, ${1 - Math.min(drag / 500, 0.6)})` }}
    >
      <div
        ref={stripRef}
        {...dragHandlers}
        onScroll={(event) => {
          const strip = event.currentTarget;
          if (strip.clientWidth) setIndex(Math.round(strip.scrollLeft / strip.clientWidth));
        }}
        className="hide-scrollbar flex size-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain touch-pan-x"
        style={{ translate: `0 ${drag}px`, transition: drag ? undefined : "translate 220ms ease-out" }}
      >
        {posts.map((item, position) => (
          <div key={item.id} className="relative h-full w-full shrink-0 snap-center snap-always">
            {/* Solo la actual y las de al lado: con muchas fotos, armarlas todas gasta datos y memoria. */}
            {Math.abs(position - index) <= 1 && <ViewerImage url={item.headerImageUrl} alt={item.title || item.content || "Foto"} />}
          </div>
        ))}
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between px-4 pt-[calc(0.75rem+var(--root-safe-top))]">
        <span className="rounded-full bg-black/45 px-3 py-1.5 text-[13px] font-semibold tabular-nums">
          {index + 1} de {posts.length}
        </span>
        <button type="button" autoFocus onClick={onClose} aria-label="Cerrar" className={`${roundButton} pointer-events-auto`}>
          <X className="size-[22px]" aria-hidden="true" />
        </button>
      </div>

      {index > 0 && (
        <button type="button" onClick={() => go(-1)} aria-label="Foto anterior" className={`${roundButton} absolute left-6 top-1/2 hidden -translate-y-1/2 md:flex`}>
          <ChevronLeft className="size-6" aria-hidden="true" />
        </button>
      )}
      {index < posts.length - 1 && (
        <button type="button" onClick={() => go(1)} aria-label="Foto siguiente" className={`${roundButton} absolute right-6 top-1/2 hidden -translate-y-1/2 md:flex`}>
          <ChevronRight className="size-6" aria-hidden="true" />
        </button>
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 bg-gradient-to-t from-black/75 to-transparent px-5 pb-[calc(1.25rem+var(--root-safe-bottom))] pt-14">
        {post.content && <p className="m-0 line-clamp-2 max-w-xl text-center text-[14px] leading-[1.4] [overflow-wrap:anywhere]">{post.content}</p>}
        <Link
          href={`/posts/${post.id}`}
          onClick={onClose}
          className="pointer-events-auto flex h-11 items-center rounded-full bg-white/[0.14] px-5 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-accent"
        >
          Ver publicación
        </Link>
      </div>
    </div>,
    document.body,
  );
}

function ViewerImage({ url, alt }: { url?: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!isValidImageUrl(url) || failed) {
    return (
      <span className="absolute inset-0 flex items-center justify-center text-white/40">
        <ImageOff className="size-8" aria-hidden="true" />
      </span>
    );
  }
  return <Image src={url.trim()} alt={alt} fill sizes="100vw" draggable={false} onError={() => setFailed(true)} className="select-none object-contain" />;
}
