"use client";

import { useState, type FormEvent } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { apiErrorMessage } from "@/lib/apiErrors";
import { BIO_MAX, bioLength, normalizeBio } from "@/lib/bio";
import { cn } from "@/lib/utils";
import "./settings.css";

const FORM_ID = "bio-form";

interface BioSheetProps {
  open: boolean;
  onClose: () => void;
  bio: string;
  isSaving: boolean;
  onSave: (bio: string) => Promise<void>;
}

/** Configuración → "Bio". Vacía la borra. */
export function BioSheet({ open, onClose, bio, isSaving, onSave }: BioSheetProps) {
  const [draft, setDraft] = useState("");
  const [saveError, setSaveError] = useState("");
  const [wasOpen, setWasOpen] = useState(false);

  // Cada vez que se abre arranca de lo guardado.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setDraft(bio);
      setSaveError("");
    }
  }

  const clean = normalizeBio(draft);
  const length = bioLength(clean);
  const tooLong = length > BIO_MAX;
  const canSave = clean !== bio && !tooLong && !isSaving;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    setSaveError("");
    try {
      await onSave(clean);
      onClose();
    } catch (error) {
      setSaveError(apiErrorMessage(error, "No pudimos guardar la bio. Probá de nuevo."));
    }
  };

  return (
    <GlassSheet
      open={open}
      onClose={onClose}
      title="Bio"
      className="name-sheet"
      footer={
        <button
          type="submit"
          form={FORM_ID}
          disabled={!canSave}
          className="h-[54px] w-full rounded-[27px] bg-accent text-[16px] font-bold text-on-accent transition-[opacity,scale] duration-200 active:scale-[0.98] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {isSaving ? "Guardando…" : "Guardar"}
        </button>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={(event) => void submit(event)} className="px-3 pb-4 pt-3">
        <label htmlFor="settings-bio" className="mb-2 block px-1 font-display text-[10.5px] uppercase leading-none tracking-[0.06em] text-[rgba(245,245,247,0.55)]">
          Sobre vos
        </label>
        <div className="name-sheet__field rounded-2xl px-4 py-3">
          <textarea
            id="settings-bio"
            rows={4}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setSaveError("");
            }}
            placeholder="Qué escuchás, de dónde sos…"
            aria-invalid={tooLong ? true : undefined}
            aria-describedby="settings-bio-hint"
            className="block w-full resize-none bg-transparent text-[16px] leading-[1.4] text-ink outline-none placeholder:text-ink-3"
          />
        </div>
        <div id="settings-bio-hint" className="flex items-start justify-between gap-4 px-1 pt-2 text-[12.5px] leading-snug text-[rgba(245,245,247,0.55)]">
          <span>Se ve en tu perfil. Si es privado, solo la ven tus seguidores.</span>
          <span className={cn("num-mono shrink-0", tooLong && "text-[#FF8A80]")}>{length}/{BIO_MAX}</span>
        </div>
        {saveError && <p role="alert" className="m-0 px-1 pt-2 text-[13px] text-[#FF8A80]">{saveError}</p>}
      </form>
    </GlassSheet>
  );
}
