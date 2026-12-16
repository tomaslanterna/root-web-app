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
  readPromptedMark,
  requestAppPermission,
  supportsAppPermissions,
} from "@/lib/nativePermissions";
import {
  PERMISSION_ORDER as PERMISSION_KINDS_ALL,
  holdPartyPermissionRequests,
  missingPermissions,
  sheetPermissions,
  shouldShowPermissionsPrompt,
  type AppPermissionKind,
  type AppPermissions,
  type PromptedMark,
} from "@/lib/permissionsPrompt";

/**
 * Estado de los permisos de la app nativa (los de la fiesta: ubicación, actividad física, salud; y notificaciones). Se vuelve a consultar al
 * volver a la app, por si la persona los cambió en Ajustes. En la web no hace nada.
 */
export function useAppPermissions(enabled = true) {
  const [permissions, setPermissions] = useState<AppPermissions | null>(null);
  // Hasta leer la marca se asume que la hoja ya salió: así no aparece por un instante antes de saberlo.
  const [mark, setMark] = useState<PromptedMark>({ prompted: true, requested: [...PERMISSION_KINDS_ALL] });

  const apply = useCallback((next: AppPermissions) => {
    setMark(readPromptedMark());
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

  /** "Continuar" de la hoja: pide de a uno los que muestra (un diálogo del sistema por vez) y no vuelve a preguntar. */
  const { mutate: requestPending, isLoading: isRequesting } = useMutation(async () => {
    let requested: AppPermissionKind[] = [];
    try {
      const current = permissions ?? (await refresh());
      requested = sheetPermissions(current, readPromptedMark());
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
    /** Los permisos que muestra y pide la hoja. */
    sheetKinds: sheetPermissions(permissions, mark),
    showPrompt: enabled && shouldShowPermissionsPrompt(permissions, mark),
    missing: missingPermissions(permissions, mark.prompted),
    /** La hoja del primer inicio sigue sin responderse (o todavía no se sabe): la fiesta no pide permisos. */
    holdPartyRequests: holdPartyPermissionRequests(permissions, mark, enabled && supportsAppPermissions()),
    isRequesting,
    requestPending,
    fixPermission,
    canFix: (kind: AppPermissionKind) => Boolean(permissions && canFixPermission(kind, permissions[kind])),
  };
}
