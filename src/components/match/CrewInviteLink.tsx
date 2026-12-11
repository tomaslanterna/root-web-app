"use client";

import { useState } from "react";
import { Link2, Loader2, RefreshCw } from "lucide-react";
import { matchApi } from "@/services/match";
import { buildShareableDeepLink } from "@/lib/deepLinks";

import { shareLink as openShareSheet } from "@/lib/share";

/** Botón chico para compartir el link de invitación de la crew (cualquiera que lo abra puede unirse). */
export function CrewInviteShareButton({ crewName, inviteCode }: { crewName: string; inviteCode: string }) {
  const share = async () => {
    const url = buildShareableDeepLink(`crews/join/${inviteCode}`);
    await openShareSheet({ title: `Sumate a ${crewName} en root`, text: `Te invito a mi crew "${crewName}" en root`, url });
  };

  return (
    <button
      type="button"
      onClick={() => void share().catch(() => undefined)}
      aria-label="Compartir link de invitación"
      className="h-10 flex-1 min-w-0 px-3 rounded-full bg-surface border border-line flex items-center justify-center gap-2 text-sm font-semibold hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
    >
      <Link2 className="size-4 shrink-0 text-accent" aria-hidden="true" /> Compartir link
    </button>
  );
}

interface CrewInviteLinkResetProps {
  crewId: string;
  /** Se llama con el código nuevo después de regenerar el link. */
  onCodeChange: (inviteCode: string) => void;
}

/** Fila de Ajustes: genera un link de invitación nuevo y anula el anterior (pide confirmación). */
export function CrewInviteLinkReset({ crewId, onCodeChange }: CrewInviteLinkResetProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const regenerate = async () => {
    setResetting(true);
    setError(null);
    try {
      onCodeChange(await matchApi.regenerateCrewInviteCode(crewId));
      setConfirmingReset(false);
    } catch {
      setError("No pudimos generar un link nuevo. Probá de nuevo.");
    } finally {
      setResetting(false);
    }
  };

  if (!confirmingReset) {
    return (
      <button
        type="button"
        onClick={() => setConfirmingReset(true)}
        className="w-full min-h-12 px-3.5 flex items-center gap-3 text-left text-[15px] font-semibold hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
      >
        <RefreshCw className="size-5 shrink-0 text-ink-2" aria-hidden="true" /> Generar un link nuevo
      </button>
    );
  }

  return (
    <div className="p-3.5 flex flex-col gap-2.5">
      <p className="text-[13px] text-ink-2 m-0">El link actual va a dejar de funcionar. Tenés que compartir el nuevo.</p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => void regenerate()}
          disabled={resetting}
          className="h-10 flex-1 rounded-control bg-accent text-on-accent text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {resetting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Generar link nuevo
        </button>
        <button
          type="button"
          onClick={() => setConfirmingReset(false)}
          disabled={resetting}
          className="h-10 px-4 rounded-control bg-surface-2 border border-line text-sm font-semibold"
        >
          Cancelar
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-danger m-0">{error}</p>}
    </div>
  );
}
