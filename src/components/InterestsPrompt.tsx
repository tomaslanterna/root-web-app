"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useInterests } from "@/hooks/useInterests";
import { InterestsSheet } from "@/components/InterestsSheet";
import { PermissionsPrompt } from "@/components/PermissionsPrompt";
import { EventCountryPrompt } from "@/components/EventCountrySheet";
import { AppDownloadPrompt } from "@/components/AppDownloadPrompt";
import { useAuth } from "@/context/AuthContext";
import { needsTermsAcceptance } from "@/lib/terms";

/** Pantallas donde no se pregunta: el ingreso y la carga de datos obligatorios van primero. */
const SKIP = /^\/(login|register|forgot-password|reset-password|complete-profile|kyc)/;

/**
 * Al iniciar sesión, si la persona todavía no respondió sus intereses musicales, sube la hoja para elegirlos.
 * "Ahora no" también cuenta como respuesta: no se vuelve a preguntar (se pueden cambiar desde Configuración).
 * Recién después sube la hoja de permisos de la fiesta (PermissionsPrompt, solo en la app nativa): Términos →
 * intereses → permisos → país de los eventos (EventCountryPrompt, solo en otro país) → descargar la app
 * (AppDownloadPrompt, solo si se entró desde el QR en el celular), una hoja por vez. Sin sesión pueden salir las dos
 * últimas.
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
  const last = (
    <>
      <EventCountryPrompt />
      <AppDownloadPrompt />
    </>
  );
  if (!user) return last;
  // Después de los intereses (respondidos o cerrados por esta visita), la hoja de permisos de la app nativa; al final,
  // la del país y la de descargar la app.
  if (answered === true || (answered === false && dismissed)) return <PermissionsPrompt next={last} />;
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
