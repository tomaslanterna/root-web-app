"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { AxiosError } from "axios";
import { Camera, Loader2 } from "lucide-react";
import { cropCommunityCoverToJpeg } from "@/lib/compressImage";
import {
  COMMUNITY_COVER_HEIGHT,
  COMMUNITY_COVER_WIDTH,
  communityCoverErrorMessage,
  isLowResolutionCover,
} from "@/lib/communityCover";

interface CoverPreview {
  file: File;
  url: string;
  lowResolution: boolean;
}

interface CommunityCoverEditorProps {
  /** La portada actual (`CommunityCover`): la vista previa la reemplaza mientras se elige una nueva. */
  cover: ReactNode;
  /** Lo que va encima de la portada (degradé, nombre): sigue visible en la vista previa. */
  children?: ReactNode;
  /** La portada es propia (no la de por defecto): se puede quitar. */
  hasCustomCover: boolean;
  isSaving: boolean;
  error: unknown;
  /** Con `null` se quita la portada. */
  onSave: (image: File | null) => Promise<unknown>;
}

/**
 * Portada 5:2 con el botón "Cambiar portada" para quien gestiona la comunidad. La imagen elegida se recorta al centro
 * a 1500×600 y se muestra tal como va a quedar antes de guardarla.
 */
export function CommunityCoverEditor({ cover, children, hasCustomCover, isSaving, error, onSave }: CommunityCoverEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<CoverPreview | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [prepareError, setPrepareError] = useState<string | null>(null);

  // La URL de la vista previa se libera al cambiarla o al cerrar la info.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setPrepareError(null);
    setIsPreparing(true);
    try {
      const { file: cover, cropWidth } = await cropCommunityCoverToJpeg(file);
      setPreview({ file: cover, url: URL.createObjectURL(cover), lowResolution: isLowResolutionCover(cropWidth) });
    } catch {
      setPrepareError("No pudimos abrir esa imagen. Probá con otra foto.");
    } finally {
      setIsPreparing(false);
    }
  };

  const save = async (image: File | null) => {
    try {
      await onSave(image);
      setPreview(null);
    } catch {
      // El error lo muestra `error`.
    }
  };

  const status = (error as AxiosError | null | undefined)?.response?.status;
  const message = prepareError ?? (error ? communityCoverErrorMessage(status) : null);
  const busy = isPreparing || isSaving;

  return (
    <div className="space-y-3">
      <div className="relative aspect-[5/2] overflow-hidden rounded-[1.75rem] bg-[#111318]">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:), sin optimizar
          <img src={preview.url} alt="Vista previa de la nueva portada" className="absolute inset-0 size-full object-cover opacity-75" />
        ) : (
          cover
        )}
        {children}
        {!preview && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={busy}
            className="absolute right-3 top-3 z-[1] flex h-11 items-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3.5 text-[13px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          >
            {isPreparing ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
            Cambiar portada
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void pick(file);
          }}
        />
      </div>

      {preview ? (
        <div className="space-y-3 rounded-2xl border border-line bg-surface p-3.5">
          <p className="m-0 text-[13px] leading-snug text-ink-2">
            Así se va a ver la portada. Se recorta al centro en formato 5:2 ({COMMUNITY_COVER_WIDTH} × {COMMUNITY_COVER_HEIGHT}).
          </p>
          {preview.lowResolution && (
            <p className="m-0 text-[13px] font-semibold leading-snug text-ink">La imagen es chica y puede verse borrosa. Si podés, usá una más grande.</p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPreview(null)}
              disabled={isSaving}
              className="h-11 flex-1 rounded-control border border-line-strong bg-surface-2 text-sm font-semibold text-ink transition-colors hover:bg-[#23272D] disabled:opacity-60"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void save(preview.file)}
              disabled={isSaving}
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-control bg-accent text-sm font-semibold text-on-accent transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Guardar portada
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 px-1">
          <p className="m-0 text-xs text-ink-3">Portada 5:2. Lo importante, al centro.</p>
          {hasCustomCover && (
            <button
              type="button"
              onClick={() => void save(null)}
              disabled={busy}
              className="min-h-11 shrink-0 text-xs font-semibold text-ink-2 hover:text-ink disabled:opacity-60"
            >
              {isSaving ? "Quitando..." : "Quitar portada"}
            </button>
          )}
        </div>
      )}

      {message && <p role="alert" className="m-0 px-1 text-sm text-danger">{message}</p>}
    </div>
  );
}
