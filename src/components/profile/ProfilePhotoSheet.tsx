"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, ChevronRight, Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useCurrentProfilePhoto, useProfilePhoto } from "@/hooks/useProfilePhoto";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { Button } from "@/components/ui/Button";
import { compressImageToJpeg } from "@/lib/compressImage";
import type { AuthUser } from "@/types/auth";

interface ProfilePhotoSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Se llama con el usuario actualizado después de guardar o quitar la foto. */
  onChange?: (user: AuthUser) => void;
  /** URL de la foto que ya se está mostrando (en el perfil), para no esperar a que llegue la actual. */
  currentPhoto?: string;
}

/**
 * Hoja "Foto de Perfil" de la cuenta con sesión: elegir otra foto de la galería (se comprime a JPEG antes de
 * subirla) o quitar la actual, con un paso de confirmación. Se abre desde Ajustes y tocando la foto en tu perfil.
 */
export function ProfilePhotoSheet({ isOpen, onClose, onChange, currentPhoto }: ProfilePhotoSheetProps) {
  const { user } = useAuth();
  const { uploadPhoto, removePhoto, uploading, removing } = useProfilePhoto();
  // La foto actual con una URL que se puede cargar (la de la sesión puede ser una clave de S3 o una URL vencida).
  const savedPhoto = useCurrentProfilePhoto(isOpen, currentPhoto);
  // Si la imagen no carga, se muestra la inicial en vez de una imagen rota.
  const [brokenPhoto, setBrokenPhoto] = useState<string | null>(null);
  // Vista previa de la foto elegida (data URL); vacía = se muestra la actual.
  const [preview, setPreview] = useState("");
  // Archivo ya comprimido listo para subir.
  const [file, setFile] = useState<File | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Quitar foto: la hoja pasa a un paso de confirmación antes de borrarla.
  const [confirmRemove, setConfirmRemove] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cada vez que se abre arranca de cero: foto actual, sin errores y sin la confirmación.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setPreview("");
      setFile(null);
      setSaved(false);
      setError(null);
      setConfirmRemove(false);
      setBrokenPhoto(null);
    }
  }

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  const shownPhoto = preview || (savedPhoto && savedPhoto !== brokenPhoto ? savedPhoto : "");
  const currentPhotoOk = savedPhoto && savedPhoto !== brokenPhoto ? savedPhoto : "";
  const initial = user?.name ? user.name[0]?.toUpperCase() : "U";

  const close = () => {
    if (removing || uploading) return;
    onClose();
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setError(null);
    let compressed: File;
    try {
      compressed = await compressImageToJpeg(picked, 512, 0.82);
    } catch {
      setError("No pudimos procesar esa imagen. Probá con otra foto.");
      return;
    }
    setFile(compressed);
    const reader = new FileReader();
    reader.onload = (event) => {
      if (typeof event.target?.result === "string") setPreview(event.target.result);
    };
    reader.readAsDataURL(compressed);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      onClose();
      return;
    }
    setError(null);
    try {
      const updated = await uploadPhoto(file);
      setFile(null);
      setSaved(true);
      onChange?.(updated);
      closeTimer.current = setTimeout(() => {
        setSaved(false);
        onClose();
      }, 700);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRemove = async () => {
    setError(null);
    try {
      const updated = await removePhoto();
      onChange?.({ ...updated, avatarUrl: undefined });
      onClose();
    } catch (err) {
      setConfirmRemove(false);
      setError((err as Error).message);
    }
  };

  return (
    <GlassSheet
      open={isOpen}
      onClose={close}
      title="Foto de Perfil"
      subtitle="Actualizá tu imagen en root"
    >
      <div className="px-3 pt-1">
        {confirmRemove ? (
          <div className="p-5 flex flex-col items-center gap-5 text-center">
            <div className="flex items-center gap-4 pt-2" aria-hidden="true">
              <div className="size-20 rounded-full overflow-hidden border-2 border-line bg-surface-2 opacity-60">
                {currentPhotoOk && <img src={currentPhotoOk} alt="" className="size-full object-cover" onError={() => setBrokenPhoto(currentPhotoOk)} />}
              </div>
              <ChevronRight className="size-5 text-ink-3" />
              <div className="size-20 rounded-full border-2 border-line bg-surface-2 flex items-center justify-center">
                <span className="text-2xl font-bold text-ink-2">{initial}</span>
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="font-display text-lg font-bold text-ink">¿Quitar tu foto de perfil?</p>
              <p className="text-sm text-ink-2 max-w-xs">
                En tu perfil se va a ver la inicial de tu nombre. Podés subir otra foto cuando quieras.
              </p>
            </div>
            <div className="w-full flex flex-col gap-2.5 pt-2 pb-6">
              <Button
                type="button"
                variant="danger"
                onClick={handleRemove}
                disabled={removing}
                className="w-full h-12 text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 bg-danger text-on-accent border-transparent hover:bg-danger/90"
              >
                {removing ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Quitando…
                  </>
                ) : (
                  "Quitar foto"
                )}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConfirmRemove(false)}
                disabled={removing}
                className="w-full h-12 text-sm font-bold"
              >
                Cancelar
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="p-5 flex flex-col items-center gap-5">
            <div className="flex flex-col items-center gap-3 pt-2">
              <div className="relative group">
                <div className="size-32 rounded-full overflow-hidden border-2 border-line bg-surface-2 flex items-center justify-center shadow-lg">
                  {shownPhoto ? (
                    <img
                      src={shownPhoto}
                      alt="Tu foto de perfil"
                      className="size-full object-cover"
                      onError={() => {
                        if (shownPhoto === savedPhoto) setBrokenPhoto(savedPhoto);
                      }}
                    />
                  ) : (
                    <span className="text-3xl font-bold text-ink-2">{initial}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-1 right-1 size-10 bg-accent text-on-accent rounded-full shadow-lg flex items-center justify-center hover:bg-accent-hover transition-transform active:scale-95 cursor-pointer"
                  title="Elegir foto"
                  aria-label="Elegir foto"
                >
                  <Camera className="size-5" />
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoSelect} className="hidden" />
              </div>

              <div className="text-center">
                <p className="text-sm font-bold text-ink">{user?.name || "Usuario"}</p>
                {user?.username && <p className="text-xs text-ink-3">@{user.username}</p>}
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                Elegir otra foto de la galería
              </button>

              {savedPhoto && !file && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setConfirmRemove(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-danger hover:underline cursor-pointer"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Quitar foto
                </button>
              )}
            </div>

            {error && (
              <p className="text-xs text-danger bg-danger/10 border border-danger/25 rounded-control p-2.5 font-medium w-full text-center">
                {error}
              </p>
            )}

            <div className="w-full pt-2 pb-6">
              <Button
                type="submit"
                variant="primary"
                disabled={uploading || saved || !file}
                className="w-full h-12 text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2"
              >
                {uploading ? (
                  <>
                    <Loader2 className="size-4 animate-spin" />
                    Guardando…
                  </>
                ) : saved ? (
                  <>
                    <Check className="size-4 text-on-accent" />
                    ¡Foto actualizada!
                  </>
                ) : (
                  "Guardar Foto"
                )}
              </Button>
            </div>
          </form>
        )}
      </div>
    </GlassSheet>
  );
}
