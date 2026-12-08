"use client";

import { Activity, HeartPulse, Loader2, MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { useAppPermissions } from "@/hooks/useAppPermissions";
import { pendingPermissions, type AppPermissionKind } from "@/lib/permissionsPrompt";

const ROWS: Record<AppPermissionKind, { icon: ReactNode; title: string; body: string }> = {
  location: {
    icon: <MapPin className="size-5" aria-hidden="true" />,
    title: "Ubicación",
    body: "Para saber que llegaste a la fiesta y ponerte EN VIVO. Solo mientras usás la app.",
  },
  motion: {
    icon: <Activity className="size-5" aria-hidden="true" />,
    title: "Actividad física",
    body: "Para contar tus pasos mientras bailás y sumarte al ranking.",
  },
  health: {
    icon: <HeartPulse className="size-5" aria-hidden="true" />,
    title: "Salud",
    body: "Para sumar los pasos de tu reloj. Solo leemos los pasos.",
  },
};

/**
 * Primera vez que se abre la app nativa: explica para qué sirve cada permiso de la fiesta y, con "Continuar", pide los
 * que falten de a uno (los diálogos del sistema permiten negarlos). Se muestra una sola vez por instalación y solo si
 * falta responder alguno. Sin "Ahora no": Apple (guideline 5.1.1) rechaza las pantallas previas que permiten saltear
 * el pedido. La monta InterestsPrompt, después de Términos e intereses, para que nunca haya dos hojas a la vez.
 */
export function PermissionsPrompt() {
  const { permissions, showPrompt, isRequesting, requestPending } = useAppPermissions();
  if (!showPrompt || !permissions) return null;

  return (
    <PermissionsSheet
      pending={pendingPermissions(permissions)}
      isRequesting={isRequesting}
      onContinue={() => void requestPending(undefined).catch(() => undefined)}
    />
  );
}

interface PermissionsSheetProps {
  pending: AppPermissionKind[];
  isRequesting: boolean;
  onContinue: () => void;
}

/** La hoja en sí, sin estado: los permisos que faltan y el botón "Continuar". */
export function PermissionsSheet({ pending, isRequesting, onContinue }: PermissionsSheetProps) {
  return (
    <BottomSheet
      isOpen
      dismissible={false}
      onClose={() => undefined}
      title="Prepará la app para la fiesta"
      subtitle="Te vamos a pedir estos permisos"
      initialHeight={pending.length > 2 ? 620 : 500}
      minHeight={440}
      bodyClassName="flex flex-col gap-4"
    >
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        {pending.map((kind) => (
          <li key={kind} className="flex items-start gap-3 rounded-card border border-line bg-surface-2 p-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent/10 text-accent">
              {ROWS[kind].icon}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink">{ROWS[kind].title}</span>
              <span className="mt-0.5 block text-sm leading-[1.45] text-ink-2">{ROWS[kind].body}</span>
            </span>
          </li>
        ))}
      </ul>

      <p className="m-0 text-[13px] leading-relaxed text-ink-3">
        Podés cambiarlos cuando quieras desde los Ajustes del teléfono. Sin ellos la app funciona igual, pero no cuenta
        tus pasos en la fiesta.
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
    </BottomSheet>
  );
}
