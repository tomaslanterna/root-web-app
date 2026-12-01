"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ImagePlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/Modal";
import { useAuth } from "@/context/AuthContext";
import { useCreatePhotoPost } from "@/hooks/useCreatePhotoPost";
import { useNativeBackHandler } from "@/hooks/useNativeBack";
import { cn } from "@/lib/utils";
import {
  CROP_ASPECTS,
  INITIAL_CROP,
  clampCrop,
  renderCroppedImage,
  type CropAspect,
  type CropState,
  type ImageSize,
} from "@/lib/imageCrop";
import type { Post } from "@/types/posts";
import { PhotoCropEditor } from "./PhotoCropEditor";
import { PostPreview } from "./PostPreview";

const CAPTION_MAX = 2200;
const ASPECT_OPTIONS: { value: CropAspect; label: string }[] = [
  { value: "1:1", label: "Cuadrada" },
  { value: "4:5", label: "Vertical" },
  { value: "9:16", label: "Historia" },
];

interface CreatePostFlowProps {
  isOpen: boolean;
  /** Foto elegida en el paso 1 (selector del sistema, desde el + del perfil). */
  file: File | null;
  onClose: () => void;
  onPostCreated: (post: Post) => void;
  /** Vuelve a abrir el selector de fotos para cambiarla. */
  onPickAnother: () => void;
  /** Publicaciones actuales del perfil, para la vista previa de la grilla. */
  profilePosts?: Post[];
}

type Step = "edit" | "preview";

/** Pasos 2 y 3 de publicar una foto: recortar + pie de foto, y vista previa con el botón para compartir. */
export function CreatePostFlow({ isOpen, file, onClose, onPostCreated, onPickAnother, profilePosts }: CreatePostFlowProps) {
  const { user } = useAuth();
  const { createPost, isPublishing, error: publishError } = useCreatePhotoPost();

  const [step, setStep] = useState<Step>("edit");
  const [source, setSource] = useState<{ url: string; img: HTMLImageElement; size: ImageSize } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aspect, setAspect] = useState<CropAspect>("4:5");
  const [crop, setCrop] = useState<CropState>(INITIAL_CROP);
  const [caption, setCaption] = useState("");
  const [cropped, setCropped] = useState<{ file: File; url: string } | null>(null);
  const [isPreparing, setIsPreparing] = useState(false);
  const [prepareError, setPrepareError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // La URL de la foto recortada queda en la grilla después de publicar: no se libera.
  const keepCroppedUrl = useRef(false);

  // Cargar la foto elegida (también cuando se cambia por otra).
  useEffect(() => {
    if (!isOpen || !file) return;
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const size = { width: img.naturalWidth, height: img.naturalHeight };
      // Como Instagram: las verticales arrancan en 4:5 y el resto en cuadrada.
      const initialAspect: CropAspect = size.height > size.width ? "4:5" : "1:1";
      setSource({ url, img, size });
      setAspect(initialAspect);
      setCrop(clampCrop(size, CROP_ASPECTS[initialAspect], INITIAL_CROP));
      setLoadError(null);
      setStep("edit");
    };
    img.onerror = () => {
      if (!cancelled) setLoadError("No pudimos abrir esa foto. Probá con otra.");
    };
    img.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [isOpen, file]);

  // Liberar la foto recortada anterior al reemplazarla o al cerrar.
  useEffect(() => {
    if (!cropped) return;
    return () => {
      if (!keepCroppedUrl.current) URL.revokeObjectURL(cropped.url);
    };
  }, [cropped]);

  // Mientras el flujo está abierto la página de atrás no scrollea.
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  const reset = () => {
    setStep("edit");
    setSource(null);
    setLoadError(null);
    setCaption("");
    setCropped(null);
    setPrepareError(null);
    setConfirmDiscard(false);
    setCrop(INITIAL_CROP);
  };

  const close = () => {
    reset();
    onClose();
  };

  const requestClose = () => {
    if (isPublishing) return;
    if (caption.trim()) setConfirmDiscard(true);
    else close();
  };

  const handleBack = () => {
    if (confirmDiscard) setConfirmDiscard(false);
    else if (step === "preview") {
      if (!isPublishing) setStep("edit");
    } else requestClose();
  };

  useNativeBackHandler(isOpen, handleBack);

  const handleAspectChange = (next: CropAspect) => {
    setAspect(next);
    if (source) setCrop((current) => clampCrop(source.size, CROP_ASPECTS[next], current));
  };

  const handleCropChange = useCallback((next: CropState) => setCrop(next), []);

  const goToPreview = async () => {
    if (!source || isPreparing) return;
    setIsPreparing(true);
    setPrepareError(null);
    try {
      const out = await renderCroppedImage(source.img, CROP_ASPECTS[aspect], crop, file?.name);
      keepCroppedUrl.current = false;
      setCropped({ file: out, url: URL.createObjectURL(out) });
      setStep("preview");
    } catch (err) {
      setPrepareError(err instanceof Error ? err.message : "No pudimos preparar la foto.");
    } finally {
      setIsPreparing(false);
    }
  };

  const handlePublish = async () => {
    if (!cropped || isPublishing) return;
    try {
      const post = await createPost({ image: cropped.file, caption, localPreviewUrl: cropped.url });
      keepCroppedUrl.current = post.headerImageUrl === cropped.url;
      onPostCreated(post);
      close();
    } catch {
      // El mensaje queda en publishError.
    }
  };

  if (!isOpen) return null;

  const title = step === "edit" ? "Editar" : "Vista previa";
  const stepNumber = step === "edit" ? 2 : 3;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nueva publicación"
      className="fixed inset-0 z-[70] flex flex-col bg-bg text-ink animate-in fade-in duration-200"
    >
      <header className="shrink-0 border-b border-line bg-bg pt-[var(--root-safe-top)]">
        <div className="mx-auto flex h-14 w-full max-w-lg items-center justify-between gap-3 px-3">
          <button
            type="button"
            onClick={handleBack}
            disabled={isPublishing}
            aria-label={step === "edit" ? "Cerrar" : "Volver a editar"}
            className="size-11 rounded-full text-ink-2 hover:bg-white/10 hover:text-ink transition-colors flex items-center justify-center disabled:opacity-40 cursor-pointer"
          >
            {step === "edit" ? <X className="size-5" /> : <ArrowLeft className="size-5" />}
          </button>

          <div className="flex flex-col items-center leading-tight">
            <h2 className="m-0 text-base font-bold">{title}</h2>
            <span className="num-mono text-[11px] text-ink-3">Paso {stepNumber} de 3</span>
          </div>

          {step === "edit" ? (
            <button
              type="button"
              onClick={() => void goToPreview()}
              disabled={!source || isPreparing}
              className="h-11 min-w-11 px-2 text-sm font-bold text-accent disabled:opacity-40 hover:brightness-110 transition-all flex items-center justify-center cursor-pointer"
            >
              {isPreparing ? <Loader2 className="size-4 animate-spin" aria-label="Preparando" /> : "Siguiente"}
            </button>
          ) : (
            <span className="size-11" aria-hidden="true" />
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-lg pb-6">
          {step === "edit" && (
            <div className="flex flex-col gap-5 pt-0 sm:pt-4">
              {source ? (
                <PhotoCropEditor
                  src={source.url}
                  image={source.size}
                  aspect={aspect}
                  crop={crop}
                  onCropChange={handleCropChange}
                />
              ) : (
                <div className="flex aspect-[4/5] w-full items-center justify-center bg-surface text-ink-3">
                  {loadError ? (
                    <p className="px-6 text-center text-sm text-danger">{loadError}</p>
                  ) : (
                    <Loader2 className="size-6 animate-spin" aria-label="Cargando foto" />
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 px-4">
                <div role="radiogroup" aria-label="Formato" className="flex gap-1 rounded-full border border-line bg-surface p-1">
                  {ASPECT_OPTIONS.map((option) => {
                    const selected = aspect === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={`${option.label} ${option.value}`}
                        onClick={() => handleAspectChange(option.value)}
                        disabled={!source}
                        className={cn(
                          "h-9 min-w-[52px] rounded-full px-3 text-xs font-bold num-mono transition-colors cursor-pointer disabled:opacity-40",
                          selected ? "bg-accent text-on-accent" : "text-ink-2 hover:text-ink hover:bg-white/[0.06]",
                        )}
                      >
                        {option.value}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onPickAnother}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-2 text-xs font-bold text-ink-2 hover:text-ink transition-colors cursor-pointer"
                >
                  <ImagePlus className="size-4 text-accent" aria-hidden="true" />
                  Cambiar foto
                </button>
              </div>

              <div className="space-y-2 px-4">
                <label htmlFor="post-caption" className="text-xs font-bold uppercase tracking-wider text-ink-2">
                  Pie de foto
                </label>
                <textarea
                  id="post-caption"
                  rows={3}
                  maxLength={CAPTION_MAX}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Escribí un pie de foto..."
                  className="w-full resize-none rounded-control border border-line bg-surface-2 p-4 text-base sm:text-sm leading-relaxed text-ink outline-none placeholder:text-ink-3 focus:border-accent transition-colors"
                />
                <div className="flex justify-end">
                  <span className="num-mono text-[11px] text-ink-3">
                    {caption.length} / {CAPTION_MAX}
                  </span>
                </div>
                {prepareError && <p className="text-xs font-semibold text-danger">{prepareError}</p>}
              </div>
            </div>
          )}

          {step === "preview" && cropped && (
            <div className="sm:pt-4">
              <PostPreview
                imageUrl={cropped.url}
                ratio={CROP_ASPECTS[aspect]}
                caption={caption}
                user={user}
                profilePosts={profilePosts}
              />
            </div>
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-line bg-bg px-4 pt-3 pb-[calc(0.75rem+var(--root-safe-bottom))]">
        <div className="mx-auto w-full max-w-lg space-y-2">
          {step === "preview" && publishError && (
            <p role="alert" className="text-center text-xs font-semibold text-danger">{publishError}</p>
          )}
          {step === "edit" ? (
            <Button type="button" size="full" onClick={() => void goToPreview()} disabled={!source || isPreparing}>
              {isPreparing && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Ver vista previa
            </Button>
          ) : (
            <Button type="button" size="full" onClick={() => void handlePublish()} disabled={isPublishing}>
              {isPublishing ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Publicando...
                </>
              ) : (
                "Compartir"
              )}
            </Button>
          )}
        </div>
      </footer>

      <ConfirmModal
        isOpen={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="¿Descartar publicación?"
        message="Si salís ahora se pierden la foto editada y el pie de foto."
        confirmText="Descartar"
        cancelText="Seguir editando"
        variant="danger"
        onConfirm={close}
      />
    </div>
  );
}
