"use client";

import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import type { CameraPermission } from "@/lib/rootFinder";

interface FinderCameraSheetProps {
  /** "prompt": el sistema todavía no preguntó; "denied": se activa en Ajustes. */
  permission: Extract<CameraPermission, "prompt" | "denied">;
  /** Sin nombre (al abrir la pantalla, antes de elegir a quién buscar) habla de la crew. */
  friendName?: string;
  onRequest: () => Promise<void>;
}

/**
 * En iPhone 14 y posteriores la flecha hacia otro iPhone usa la cámara (ARKit) además de UWB. Sin el permiso, iOS corta
 * la sesión y solo queda la distancia. Se pide apenas se empieza a compartir (no recién al buscar a alguien: en la fiesta
 * nadie se pone a dar permisos) y, si se negó, otra vez al buscar a un amigo. Una vez por visita a la pantalla.
 *
 * Antes del diálogo del sistema ("prompt") no hay "Ahora no": Apple (5.1.1) rechaza las pantallas previas que dejan
 * saltear el pedido, y el diálogo ya permite negarlo. Con el permiso negado sí se puede cerrar.
 */
export function FinderCameraSheet({ permission, friendName, onRequest }: FinderCameraSheetProps) {
  const [closed, setClosed] = useState(false);
  const [busy, setBusy] = useState(false);
  const denied = permission === "denied";

  const handle = async () => {
    setBusy(true);
    try {
      await onRequest();
    } finally {
      setBusy(false);
      setClosed(true);
    }
  };

  return (
    <BottomSheet
      isOpen={!closed}
      dismissible={denied}
      onClose={() => setClosed(true)}
      title="Activá la cámara para la flecha"
      subtitle={friendName ? `Para guiarte hasta ${friendName}` : "Para que la flecha te guíe hasta tu crew"}
      initialHeight={430}
      minHeight={380}
      bodyClassName="flex flex-col gap-4"
    >
      <div className="flex items-start gap-3 rounded-card border border-line bg-surface-2 p-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent/10 text-accent">
          <Camera className="size-5" aria-hidden="true" />
        </span>
        <p className="m-0 text-sm leading-[1.45] text-ink-2">
          Tu iPhone calcula hacia dónde está tu amigo con la cámara y el chip de ubicación precisa. Solo se usa con esta
          pantalla abierta: no sacamos fotos ni grabamos nada.
        </p>
      </div>
      {denied && (
        <p className="m-0 text-[13px] leading-relaxed text-ink-3">
          La negaste antes. Se activa en Ajustes → root → Cámara. Sin ella ves la distancia exacta, pero no la flecha.
        </p>
      )}
      <div className="mt-auto flex flex-col gap-2">
        <Button type="button" size="full" disabled={busy} onClick={() => void handle()} className="h-[52px] text-base">
          {busy ? <Loader2 className="size-5 animate-spin" aria-label="Pidiendo permiso" /> : denied ? "Abrir Ajustes" : "Continuar"}
        </Button>
        {denied && (
          <Button type="button" variant="secondary" size="full" onClick={() => setClosed(true)} className="h-[48px]">
            Ahora no
          </Button>
        )}
      </div>
    </BottomSheet>
  );
}
