"use client";

import "@/components/app-download-sheet.css";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Bell, Footprints, Users, type LucideIcon } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { useEventCountry } from "@/hooks/useEventCountry";
import {
  markAppDownloadShown,
  useAppDownloadCapture,
  usePendingAppDownload,
  useSplashDone,
} from "@/hooks/useAppDownloadPrompt";
import { storeUrl, type PendingAppDownload } from "@/lib/appDownload";

/** Después del splash, un momento para que se vea la pantalla antes de que suba la hoja. */
const SHOW_DELAY_MS = 700;
/** Textos legales y soporte: se leen sin interrupciones (igual que la hoja del país). */
const SKIP = /^\/(terms|privacy|support)/;

const BENEFITS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Footprints, title: "Tus pasos en la fiesta", text: "Contamos lo que bailás y competís con tu crew en vivo." },
  { icon: Users, title: "Tu crew a mano", text: "Armá la previa, chateá y encontralos en la fiesta." },
  { icon: Bell, title: "Avisos al toque", text: "Enterate cuando tu crew te busca o sale un evento nuevo." },
];

/** Lee el `?utm_source=qr` al abrir la web. No dibuja nada; va una sola vez en el layout. */
export function AppDownloadSync() {
  useAppDownloadCapture();
  return null;
}

/**
 * Quien entra a la web desde el QR de una campaña, en el iPhone o iPad: hoja que invita a bajar la app de App Store.
 * En Android todavía no sale (la app no está en Google Play; ver SHEET_PLATFORMS), pero la variante ya está armada. La monta InterestsPrompt al final de la fila de hojas (Términos → intereses → permisos →
 * país → esta), así nunca sale encima de otra. Una vez por campaña en cada teléfono.
 */
export function AppDownloadPrompt() {
  const pathname = usePathname();
  const pending = usePendingAppDownload();
  const splashDone = useSplashDone();
  const { country, needsChoice } = useEventCountry();
  const [shown, setShown] = useState<PendingAppDownload | null>(null);
  const [open, setOpen] = useState(false);

  // Espera a que se vaya el splash y a saber el país (la hoja del país va antes).
  const ready = Boolean(pending) && splashDone && country !== null && !needsChoice && !SKIP.test(pathname);
  useEffect(() => {
    if (!ready || !pending) return;
    const timer = setTimeout(() => {
      markAppDownloadShown(pending.campaign);
      setShown(pending);
      setOpen(true);
    }, SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [ready, pending]);

  if (!shown) return null;
  const ios = shown.platform === "ios";
  const close = () => setOpen(false);

  return (
    <GlassSheet open={open} onClose={close} title="Descargá la app" className="app-dl-sheet">
      <div className="flex flex-col px-4 pt-4">
        <p className="m-0 font-display text-[11px] tracking-[0.02em] text-accent">
          {ios ? "Root para iPhone" : "Root para Android"}
        </p>
        <h3 className="m-0 mt-2.5 font-display text-[24px] leading-[1.02] tracking-[0.02em] text-[#F5F5F7]">
          La fiesta se vive mejor en la app
        </h3>

        <ul className="m-0 mt-7 p-0 list-none flex flex-col gap-5">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-4">
              <span className="app-dl-sheet__benefit-icon shrink-0 flex items-center justify-center" aria-hidden="true">
                <Icon className="size-5" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex flex-col gap-1">
                <span className="text-[16px] font-semibold leading-tight text-[#F5F5F7]">{title}</span>
                <span className="text-[14px] leading-snug text-[#8E8E93]">{text}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="pt-9 flex flex-col gap-2.5">
          {/* Link común (no itms-apps://): Safari, Chrome y los navegadores de Instagram o WhatsApp lo abren en la tienda. */}
          <a
            href={storeUrl(shown.platform, shown.campaign)}
            onClick={close}
            className="h-[54px] w-full rounded-full bg-accent text-[#0A0A0D] text-[17px] font-semibold inline-flex items-center justify-center gap-2 no-underline active:scale-[0.98] transition-transform motion-reduce:transition-none hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {ios ? <AppleLogo /> : <PlayLogo />}
            {ios ? "Descargar en el App Store" : "Descargar en Google Play"}
          </a>
          <button
            type="button"
            onClick={close}
            className="h-[50px] w-full rounded-full bg-white/[0.06] text-[#F5F5F7] text-[16px] font-semibold shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.14)] hover:bg-white/[0.1] active:scale-[0.98] transition-[transform,background-color] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Seguir en la web
          </button>
        </div>
      </div>
    </GlassSheet>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 384 512" className="size-[18px] -mt-0.5" fill="currentColor" aria-hidden="true">
      <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
    </svg>
  );
}

function PlayLogo() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden="true">
      <path d="M4.6 2.2a1.5 1.5 0 0 0-.6 1.2v17.2c0 .5.2.9.6 1.2l9.7-9.8-9.7-9.8Zm11.1 8.4L6.4 1.3l11.3 6.5-2 2.8Zm0 2.8 2 2.8-11.3 6.5 9.3-9.3Zm3.3-4.7 2.5 1.4c1 .6 1 2.2 0 2.8L19 14.3l-2.3-2.3L19 8.7Z" />
    </svg>
  );
}
