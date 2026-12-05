"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";

interface AvatarPeekProps {
  open: boolean;
  src: string;
  name?: string;
}

/**
 * Vista previa de la foto de perfil mientras se mantiene apretada (como en Instagram): la foto grande y redonda
 * en el centro, con el fondo oscurecido y desenfocado. Se cierra al soltar; no recibe toques.
 */
export function AvatarPeek({ open, src, name }: AvatarPeekProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      className="avatar-peek fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-md pointer-events-none select-none"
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
