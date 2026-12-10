"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useInterests } from "@/hooks/useInterests";
import { InterestsSheet } from "@/components/InterestsSheet";
import { PermissionsPrompt } from "@/components/PermissionsPrompt";
import { EventCountryPrompt } from "@/components/EventCountrySheet";
import { useAuth } from "@/context/AuthContext";
import { needsTermsAcceptance } from "@/lib/terms";

/** Pantallas donde no se pregunta: el ingreso y la carga de datos obligatorios van primero. */
const SKIP = /^\/(login|register|forgot-password|reset-password|complete-profile|kyc)/;

/**
 * Al iniciar sesión, si la persona todavía no respondió sus intereses musicales, sube la hoja para elegirlos.
 * "Ahora no" también cuenta como respuesta: no se vuelve a preguntar (se pueden cambiar desde Configuración).
 * Recién después sube la hoja de permisos de la fiesta (PermissionsPrompt, solo en la app nativa): Términos →
 * intereses → permisos → país de los eventos (EventCountryPrompt, solo en otro país), una hoja por vez. Sin sesión la
 * única que puede salir es la del país.
 */
export function InterestsPrompt() {
  const pathname = usePathname();
  const { answered, options, genres, isSaving, saveInterests } = useInterests();
  const [dismissed, setDismissed] = useState(false);
  const { user, isLoading: isLoadingSession } = useAuth();
  // Primero los Términos (TermsAcceptanceSheet): las dos hojas no se muestran a la vez.
  const pendingTerms = Boolean(user && needsTermsAcceptance(user));

  const canPrompt = !pendingTerms && !SKIP.test(pathname);
  if (!canPrompt || isLoadingSession) return null;
  if (!user) return <EventCountryPrompt />;
  // Después de los intereses (respondidos o cerrados por esta visita), la hoja de permisos de la app nativa; al final, la del país.
  if (answered === true || (answered === false && dismissed)) return <PermissionsPrompt next={<EventCountryPrompt />} />;
  if (answered !== false) return null;

  return (
    <InterestsSheet
      isOpen
      mode="onboarding"
      options={options}
      initialGenres={genres}
      isSaving={isSaving}
      onSave={saveInterests}
      // Cerrar con la X o deslizando la oculta por esta visita; vuelve a preguntar la próxima vez que entre.
      onClose={() => setDismissed(true)}
    />
  );
}
