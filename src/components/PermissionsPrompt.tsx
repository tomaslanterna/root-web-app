"use client";

import { Activity, Bell, Download, HeartPulse, Loader2, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { Button } from "@/components/ui/Button";
import { useAppPermissions } from "@/hooks/useAppPermissions";
import { openHealthConnectInstall, platform } from "@/lib/nativePermissions";
import { PARTY_PERMISSIONS, healthName, type AppPermissionKind } from "@/lib/permissionsPrompt";

type SheetPlatform = "ios" | "android";

function rowFor(kind: AppPermissionKind, os: SheetPlatform): { icon: ReactNode; title: string; body: string } {
  if (kind === "location") {
    return {
      icon: <MapPin className="size-5" aria-hidden="true" />,
      title: "Ubicación",
      body: "Para saber que llegaste a la fiesta y ponerte EN VIVO. Solo mientras usás la app.",
    };
  }
  if (kind === "notifications") {
    return {
      icon: <Bell className="size-5" aria-hidden="true" />,
      title: "Notificaciones",
      body: "Para avisarte cuando tu crew te busca en la fiesta, te escriben o está por empezar tu evento.",
    };
  }
  if (kind === "motion") {
    return {
      icon: <Activity className="size-5" aria-hidden="true" />,
      title: "Actividad física",
      body: "Para contar tus pasos mientras bailás y sumarte al ranking.",
    };
  }
  return {
    icon: <HeartPulse className="size-5" aria-hidden="true" />,
    title: healthName(os),
    body:
      os === "android"
        ? "Para sumar los pasos de tu reloj o de apps como Google Fit y Samsung Health. Se abre Health Connect: activá Pasos. Solo leemos los pasos."
        : "Para sumar los pasos de tu Apple Watch. Solo leemos los pasos.",
  };
}

/**
 * Primera vez que se abre la app nativa: explica para qué sirve cada permiso de la fiesta y, con "Continuar", pide los
 * que falten de a uno (los diálogos del sistema permiten negarlos). Se muestra una sola vez por instalación y solo si
 * falta responder alguno. Sin "Ahora no": Apple (guideline 5.1.1) rechaza las pantallas previas que permiten saltear
 * el pedido. La monta InterestsPrompt, después de Términos e intereses, para que nunca haya dos hojas a la vez.
 * `next` es la hoja que sigue: sale cuando esta no hace falta o ya se respondió.
 */
export function PermissionsPrompt({ next = null }: { next?: ReactNode }) {
  const { permissions, sheetKinds, showPrompt, isChecking, isRequesting, requestPending } = useAppPermissions();
  if (isChecking) return null;
  if (!showPrompt || !permissions) return next;

  return (
    <PermissionsSheet
      platform={platform() === "android" ? "android" : "ios"}
      pending={sheetKinds}
      // El aviso de instalar Health Connect va solo la primera vez (con los permisos de la fiesta).
      healthConnectMissing={permissions.health === "install" && sheetKinds.some((kind) => PARTY_PERMISSIONS.includes(kind))}
      isRequesting={isRequesting}
      onContinue={() => void requestPending(undefined).catch(() => undefined)}
      onInstallHealthConnect={openHealthConnectInstall}
    />
  );
}

interface PermissionsSheetProps {
  platform: SheetPlatform;
  pending: AppPermissionKind[];
  /** Android 13 o anterior sin la app Health Connect (o desactualizada): se avisa con un link a Play Store. */
  healthConnectMissing: boolean;
  isRequesting: boolean;
  onContinue: () => void;
  onInstallHealthConnect: () => void;
}

/** La hoja en sí, sin estado: los permisos que faltan y el botón "Continuar". */
export function PermissionsSheet({
  platform: os,
  pending,
  healthConnectMissing,
  isRequesting,
  onContinue,
  onInstallHealthConnect,
}: PermissionsSheetProps) {
  const showInstall = os === "android" && healthConnectMissing;
  const rows = pending.length + (showInstall ? 1 : 0);
  const forParty = pending.some((kind) => PARTY_PERMISSIONS.includes(kind)) || showInstall;

  return (
    <GlassSheet
      open
      dismissible={false}
      onClose={() => undefined}
      title={forParty ? "Prepará la app para la fiesta" : "Que no se te pase nada"}
      subtitle={rows > 1 ? "Te vamos a pedir estos permisos" : "Te vamos a pedir este permiso"}
    >
      <div className="flex flex-col gap-4 px-3 pt-1">
        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {pending.map((kind) => {
            const row = rowFor(kind, os);
            return (
              <li key={kind} className="flex items-start gap-3 rounded-card border border-line bg-surface-2 p-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent/10 text-accent">
                  {row.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-ink">{row.title}</span>
                  <span className="mt-0.5 block text-sm leading-[1.45] text-ink-2">{row.body}</span>
                </span>
              </li>
            );
          })}
          {showInstall && (
            <li className="flex items-start gap-3 rounded-card border border-line bg-surface-2 p-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-white/5 text-ink-2">
                <HeartPulse className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">Health Connect</span>
                <span className="mt-0.5 block text-sm leading-[1.45] text-ink-2">
                  Para sumar los pasos de tu reloj necesitás la app Health Connect de Google. Sin ella contamos tus pasos
                  con el teléfono.
                </span>
                <button
                  type="button"
                  onClick={onInstallHealthConnect}
                  className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold text-ink hover:bg-white/5 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Download className="size-4" aria-hidden="true" />
                  Instalar Health Connect
                </button>
              </span>
            </li>
          )}
        </ul>

        <p className="m-0 text-[13px] leading-relaxed text-ink-3">
          {forParty
            ? "Podés cambiarlos cuando quieras desde los Ajustes del teléfono. Sin ellos la app funciona igual, pero no cuenta tus pasos en la fiesta."
            : "Podés cambiarlo cuando quieras desde los Ajustes del teléfono o de root."}
        </p>

        <div className="mt-auto flex flex-col gap-2">
          <Button
            type="button"
            size="full"
            disabled={isRequesting}
            onClick={onContinue}
            className="h-[52px] text-base"
          >
            {isRequesting ? <Loader2 className="size-5 animate-spin" aria-label="Pidiendo permisos" /> : "Continuar"}
          </Button>
        </div>
      </div>
    </GlassSheet>
  );
}
