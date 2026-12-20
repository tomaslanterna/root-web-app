"use client";

import { useEffect, useState } from "react";
import { TOAST_EVENT, type ToastAction, type ToastDetail } from "@/lib/toast";

const TOAST_MS = 2200;
const TOAST_ACTION_MS = 4500;

/** Muestra los avisos de `showToast` abajo, por encima de la barra de navegación. */
export function ToastHost() {
  const [toast, setToast] = useState<{ id: number; message: string; action?: ToastAction } | null>(null);

  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<ToastDetail | string>).detail;
      const message = typeof detail === "string" ? detail : detail?.message;
      const action = typeof detail === "string" ? undefined : detail?.action;
      if (message) setToast({ id: Date.now(), message, action });
    };
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.action ? TOAST_ACTION_MS : TOAST_MS);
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
          className="animate-fade-in flex items-center gap-3 rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-bg shadow-[0_12px_40px_rgba(0,0,0,0.5)]"
        >
          {toast.message}
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick();
                setToast(null);
              }}
              className="pointer-events-auto -my-1.5 -mr-2 rounded-full px-2.5 py-1.5 font-bold text-[#5B7A00] active:bg-black/10"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
