"use client";

import { useState } from "react";
import { Copy, Image as ImageIcon, Link2, Loader2, Smartphone } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { shareLink } from "@/lib/share";
import { showToast } from "@/lib/toast";
import { copyTextToClipboard } from "@/lib/utils";
import type { ShareCardFormat } from "@/lib/rrppShareCard";
import { downloadImageFile, shareImageFile } from "@/services/rrppShare";

interface RrppShareSheetProps {
  open: boolean;
  onClose: () => void;
  /** "Compartir evento" o "Compartir tu perfil". */
  title: string;
  /** Link con `?rp=`: lo que suma en el panel. */
  link: string;
  /** Texto que acompaña la imagen o el link. */
  caption: string;
  /** Arma la imagen en el formato pedido. */
  createImage: (format: ShareCardFormat) => Promise<File>;
}

const FORMATS: { format: ShareCardFormat; label: string; hint: string; icon: typeof Smartphone }[] = [
  { format: "story", label: "Historia", hint: "1080 × 1920", icon: Smartphone },
  { format: "post", label: "Posteo", hint: "1080 × 1350", icon: ImageIcon },
];

/**
 * Compartir como RRPP: el link propio (`?rp=`) y la imagen lista con QR, en historia o posteo. Al compartir la
 * imagen también se copia el link, para pegarlo en el sticker de link de Instagram (en las historias el texto no se toca).
 */
export function RrppShareSheet({ open, onClose, title, link, caption, createImage }: RrppShareSheetProps) {
  const [busy, setBusy] = useState<ShareCardFormat | null>(null);
  const [error, setError] = useState<string | null>(null);

  const shareImage = async (format: ShareCardFormat) => {
    if (busy) return;
    setBusy(format);
    setError(null);
    try {
      const file = await createImage(format);
      await copyTextToClipboard(link);
      const outcome = await shareImageFile(file, title, caption);
      if (outcome === "unsupported") {
        downloadImageFile(file);
        showToast("Imagen descargada y link copiado");
      } else if (outcome === "shared") {
        showToast("Link copiado: pegalo en el sticker de link");
      }
    } catch {
      setError("No pudimos generar la imagen. Probá de nuevo.");
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    showToast((await copyTextToClipboard(link)) ? "Link copiado" : "No pudimos copiar el link");
  };

  return (
    <GlassSheet open={open} onClose={onClose} title={title}>
      <div className="space-y-4 pb-2">
        <div className="rounded-2xl border border-line bg-surface p-3.5">
          <p className="m-0 text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Tu link</p>
          <p className="m-0 mt-1 break-all text-sm text-ink">{link}</p>
          <p className="m-0 mt-2 text-xs leading-snug text-ink-2">
            Quien entra por acá y marca &quot;Voy&quot; en los próximos 7 días suma en tu panel.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void copy()}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-surface-2 text-sm font-semibold text-ink transition-colors hover:bg-[#23272D]"
            >
              <Copy className="size-4" aria-hidden="true" />
              Copiar
            </button>
            <button
              type="button"
              onClick={() => void shareLink({ title, text: caption, url: link })}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-control border border-line-strong bg-surface-2 text-sm font-semibold text-ink transition-colors hover:bg-[#23272D]"
            >
              <Link2 className="size-4" aria-hidden="true" />
              Compartir link
            </button>
          </div>
        </div>

        <div>
          <p className="m-0 mb-2 px-1 text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Imagen con QR</p>
          <div className="grid grid-cols-2 gap-2">
            {FORMATS.map(({ format, label, hint, icon: Icon }) => (
              <button
                key={format}
                type="button"
                onClick={() => void shareImage(format)}
                disabled={busy !== null}
                className="flex min-h-[88px] flex-col items-start justify-between rounded-2xl bg-accent p-3.5 text-left text-on-accent transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {busy === format ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <Icon className="size-5" aria-hidden="true" />}
                <span>
                  <span className="block text-[15px] font-black">{label}</span>
                  <span className="block text-[11px] font-semibold opacity-75">{hint}</span>
                </span>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p role="alert" className="m-0 px-1 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </GlassSheet>
  );
}
