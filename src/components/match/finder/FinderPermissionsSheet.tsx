"use client";

import { useState } from "react";
import { Bell, Bluetooth, Camera, Loader2, MapPin, Radar, type LucideIcon } from "lucide-react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { Button } from "@/components/ui/Button";
import {
  FINDER_PERMISSION_COPY,
  finderPermissionBadge,
  finderPermissionBody,
  missingKey,
  type FinderPermissionKind,
} from "@/lib/finderPermissions";
import type { FinderPermissionsView } from "@/hooks/useFinderPermissions";
import { cn } from "@/lib/utils";

const ICONS: Record<FinderPermissionKind, LucideIcon> = {
  location: MapPin,
  nearby: Radar,
  bluetooth: Bluetooth,
  camera: Camera,
  notifications: Bell,
};

/**
 * "Se necesitan estos permisos": todo lo que le falta a "Buscar a la crew", junto. El botón muestra los diálogos
 * nativos de los que todavía no se respondieron, de a uno; si solo quedan negados, abre los Ajustes de root.
 *
 * Mientras haya alguno por preguntar no hay "Ahora no": Apple (5.1.1) rechaza pantallas previas que dejan saltear el
 * pedido, y el diálogo del sistema ya permite negarlo. Con solo negados (o el Bluetooth apagado) sí se puede cerrar.
 * Una vez por visita, salvo que después aparezca algo nuevo (por ejemplo, el Bluetooth cuando iOS pausa UWB).
 */
export function FinderPermissionsSheet({ permissions }: { permissions: FinderPermissionsView }) {
  /** Lo que faltaba cuando se cerró (null: abierta). */
  const [closedWith, setClosedWith] = useState<string[] | null>(null);
  const { missing, action, busy, bluetoothOff } = permissions;
  if (!action) return null;
  const settings = action === "settings";
  const bluetooth = action === "bluetooth";
  const key = missingKey(missing);
  const open = closedWith === null || key.some((k) => !closedWith.includes(k));
  const close = () => setClosedWith(key);
  const primaryLabel = settings ? "Abrir Ajustes" : bluetooth ? (bluetoothOff ? "Prender Bluetooth" : "Entendido") : "Activar permisos";
  const onPrimary = () => {
    if (settings) void permissions.openSettings();
    else if (bluetooth && bluetoothOff) void permissions.turnOnBluetooth();
    else if (bluetooth) close();
    else void permissions.requestMissing();
  };

  return (
    <GlassSheet
      open={open}
      dismissible={settings || bluetooth}
      onClose={close}
      title="Se necesitan estos permisos"
      subtitle="Para encontrar a tu crew en la fiesta"
    >
      <div className="flex flex-col gap-3 px-3 pt-1">
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {missing.map((item) => {
            const { kind, state } = item;
            const Icon = ICONS[kind];
            const copy = FINDER_PERMISSION_COPY[kind];
            return (
              <li key={kind} className="flex items-start gap-3 rounded-card border border-line bg-surface-2 p-3.5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent/10 text-accent">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="m-0 flex items-center gap-2 text-[15px] font-semibold text-ink">
                    {copy.title}
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        state === "denied" || state === "off" ? "bg-danger/15 text-danger" : "bg-accent/15 text-accent",
                      )}
                    >
                      {finderPermissionBadge(state)}
                    </span>
                  </p>
                  <p className="m-0 mt-0.5 text-[13px] leading-snug text-ink-2">{finderPermissionBody(item)}</p>
                </div>
              </li>
            );
          })}
        </ul>
        {settings && (
          <p className="m-0 text-[13px] leading-relaxed text-ink-3">
            Los negaste antes: se activan en Ajustes → root. Después volvé a esta pantalla.
          </p>
        )}
        <div className="mt-auto flex flex-col gap-2 pt-1">
          <Button
            type="button"
            size="full"
            disabled={busy}
            onClick={onPrimary}
            className="h-[52px] text-base"
          >
            {busy ? <Loader2 className="size-5 animate-spin" aria-label="Pidiendo permisos" /> : primaryLabel}
          </Button>
          {(settings || (bluetooth && bluetoothOff)) && (
            <Button type="button" variant="secondary" size="full" onClick={close} className="h-[48px]">
              Ahora no
            </Button>
          )}
        </div>
      </div>
    </GlassSheet>
  );
}
