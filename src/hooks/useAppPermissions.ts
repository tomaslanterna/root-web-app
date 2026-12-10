"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation } from "@/hooks/useMutation";
import { watchAppVisibility } from "@/lib/appVisibility";
import {
  PERMISSIONS_CHANGED,
  canFixPermission,
  checkAppPermissions,
  markPermissionsPrompted,
  openPermissionSettings,
  permissionsAlreadyPrompted,
  requestAppPermission,
  supportsAppPermissions,
} from "@/lib/nativePermissions";
import {
  holdPartyPermissionRequests,
  missingPermissions,
  pendingPermissions,
  shouldShowPermissionsPrompt,
  type AppPermissionKind,
  type AppPermissions,
} from "@/lib/permissionsPrompt";

/**
 * Estado de los permisos de la fiesta (ubicación, actividad física, salud) en la app nativa. Se vuelve a consultar al
 * volver a la app, por si la persona los cambió en Ajustes. En la web no hace nada.
 */
export function useAppPermissions(enabled = true) {
  const [permissions, setPermissions] = useState<AppPermissions | null>(null);
  const [prompted, setPrompted] = useState(true);

  const apply = useCallback((next: AppPermissions) => {
    setPrompted(permissionsAlreadyPrompted());
    setPermissions(next);
    return next;
  }, []);
  const refresh = useCallback(() => checkAppPermissions().then(apply), [apply]);

  useEffect(() => {
    if (!enabled || !supportsAppPermissions()) return;
    let active = true;
    const load = () => {
      void checkAppPermissions().then((next) => {
        if (active) apply(next);
      });
    };
    load();
    const unwatch = watchAppVisibility(
      (visible) => {
        if (visible) load();
      },
      { debounceMs: 500 },
    );
    window.addEventListener(PERMISSIONS_CHANGED, load);
    return () => {
      active = false;
      unwatch();
      window.removeEventListener(PERMISSIONS_CHANGED, load);
    };
  }, [enabled, apply]);

  /** "Continuar" de la hoja: pide de a uno los que faltan (un diálogo del sistema por vez) y no vuelve a preguntar. */
  const { mutate: requestPending, isLoading: isRequesting } = useMutation(async () => {
    let requested: AppPermissionKind[] = [];
    try {
      const current = permissions ?? (await refresh());
      requested = pendingPermissions(current);
      for (const kind of requested) {
        await requestAppPermission(kind);
      }
    } finally {
      markPermissionsPrompted(requested);
      await refresh();
      window.dispatchEvent(new Event(PERMISSIONS_CHANGED));
    }
  });

  /** Aviso en la fiesta: si el sistema todavía deja preguntar, pregunta; si no, abre los ajustes. */
  const { mutate: fixPermission } = useMutation(async (kind: AppPermissionKind) => {
    if (permissions?.[kind] === "prompt") await requestAppPermission(kind);
    else await openPermissionSettings(kind);
    await refresh();
    window.dispatchEvent(new Event(PERMISSIONS_CHANGED));
  });

  return {
    permissions,
    /** En la app nativa, hasta la primera consulta: todavía no se sabe si hay que mostrar la hoja. */
    isChecking: enabled && permissions === null && supportsAppPermissions(),
    showPrompt: enabled && shouldShowPermissionsPrompt(permissions, prompted),
    missing: missingPermissions(permissions, prompted),
    /** La hoja del primer inicio sigue sin responderse (o todavía no se sabe): la fiesta no pide permisos. */
    holdPartyRequests: holdPartyPermissionRequests(permissions, prompted, enabled && supportsAppPermissions()),
    isRequesting,
    requestPending,
    fixPermission,
    canFix: (kind: AppPermissionKind) => Boolean(permissions && canFixPermission(kind, permissions[kind])),
  };
}
