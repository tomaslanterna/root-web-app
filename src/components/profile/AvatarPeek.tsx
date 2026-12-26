"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import { lockPageScroll } from "@/lib/pageScrollLock";

interface AvatarPeekProps {
  open: boolean;
  src: string;
  name?: string;
  /** Abierta con un toque: se cierra tocando en cualquier lado, con Escape o con el botón atrás. Sin él, al soltar. */
  onClose?: () => void;
}

/**
 * Foto de perfil grande y redonda en el centro, con el fondo oscurecido y desenfocado. Al tocarla en el perfil queda
 * abierta (`onClose`); al mantenerla apretada (como en Instagram) se cierra al soltar y no recibe toques.
 */
export function AvatarPeek({ open, src, name, onClose }: AvatarPeekProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  const dismissible = open && !!onClose;
  useNativeBackHandler(dismissible, () => onClose?.());
  useEffect(() => (dismissible ? lockPageScroll() : undefined), [dismissible]);
  useEffect(() => {
    if (!dismissible) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dismissible, onClose]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      onClick={onClose}
      className={`avatar-peek fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-md select-none ${onClose ? "cursor-pointer" : "pointer-events-none"}`}
      role="dialog"
      aria-modal="true"
      aria-label={name ? `Foto de perfil de ${name}` : "Foto de perfil"}
    >
      <div className="avatar-peek__photo relative size-[min(78vw,340px)] overflow-hidden rounded-full bg-surface-2 shadow-2xl ring-1 ring-white/10">
        <Image src={src} alt="" fill sizes="340px" draggable={false} className="object-cover" />
      </div>
    </div>,
    document.body,
  );
}
