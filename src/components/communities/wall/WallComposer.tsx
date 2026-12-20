"use client";

import { useState } from "react";
import { MessageComposer } from "@/components/ui/MessageComposer";
import { wallErrorMessage } from "./wallErrors";

const MAX_LENGTH = 2000;

interface WallComposerProps {
  isRRPP: boolean;
  isPublishing: boolean;
  onPublish: (content: string) => Promise<unknown>;
}

/** Publicar en el muro: solo texto (el muro no acepta imágenes). Vive fijo al pie de la tab y crece con el texto. */
export function WallComposer({ isRRPP, isPublishing, onPublish }: WallComposerProps) {
  const [content, setContent] = useState("");
  const [error, setError] = useState<string | null>(null);
  const trimmed = content.trim();
  const remaining = MAX_LENGTH - content.length;

  const submit = async () => {
    if (!trimmed || isPublishing) return;
    setError(null);
    try {
      await onPublish(trimmed);
      setContent("");
    } catch (err) {
      setError(wallErrorMessage(err, "publicación"));
    }
  };

  // La ayuda aparece solo cuando sirve: al publicar como anuncio o cerca del límite.
  const hint = trimmed && isRRPP ? (
    "Se publica como anuncio y les avisa a los miembros."
  ) : remaining <= 200 ? (
    `Te quedan ${remaining} caracteres.`
  ) : null;

  return (
    <MessageComposer
      value={content}
      onChange={(value) => {
        setContent(value);
        if (error) setError(null);
      }}
      onSubmit={() => void submit()}
      placeholder={isRRPP ? "Compartí una novedad…" : "Escribí en el muro…"}
      label="Escribí una publicación para el muro"
      sendLabel="Publicar"
      sending={isPublishing}
      maxLength={MAX_LENGTH}
      hint={hint}
      error={error}
      variant="chat"
    />
  );
}
