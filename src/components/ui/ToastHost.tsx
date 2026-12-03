"use client";

import { useEffect, useState } from "react";
import { TOAST_EVENT } from "@/lib/toast";

const TOAST_MS = 2200;

/** Muestra los avisos de `showToast` abajo, por encima de la barra de navegación. */
export function ToastHost() {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);

  useEffect(() => {
    const onToast = (event: Event) => {
      const message = (event as CustomEvent<string>).detail;
      if (message) setToast({ id: Date.now(), message });
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--root-mobile-nav-clearance,6.5rem)+0.75rem)] z-[90] flex justify-center px-4 md:bottom-8"
    >
      {toast && (
        <div
          key={toast.id}
          className="animate-fade-in rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-bg shadow-[0_12px_40px_rgba(0,0,0,0.5)]"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
