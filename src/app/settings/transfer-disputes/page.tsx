"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronLeft, Loader2, Paperclip, RotateCcw } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { transferErrorText, useAdminTransferDisputes } from "@/hooks/useTransfers";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/Modal";
import { TabIndicator } from "@/components/ui/TabIndicator";
import { openFileUrl } from "@/lib/externalBrowser";
import { TRANSFERS_MODE } from "@/lib/features";
import { formatMoney, transferBreakdown, transferStatusLabel } from "@/lib/transfers";
import { formatDeadline } from "@/lib/transferAfterPay";
import { ticketeraLabel } from "@/lib/transferSell";
import {
  RESOLUTION_NOTE_MAX,
  canReviewTransferDisputes,
  isValidResolutionNote,
  replyState,
  resolutionEffect,
  resolutionLabel,
  shortId,
  sortDisputeCases,
  type DisputeResolution,
} from "@/lib/transferDisputesAdmin";
import type { TransferDisputeCase } from "@/services/transfers";
import { cn } from "@/lib/utils";

/**
 * /settings/transfer-disputes (W6): los reclamos de transferencias, solo para ADMIN (el backend también lo exige).
 * Se ve lo que dijo cada parte con sus archivos y se resuelve con "Devolver el pago" o "Cerrar a favor de quien
 * vendió", con un motivo que queda registrado y que ven las dos partes.
 */
export default function TransferDisputesPage() {
  const router = useRouter();
  const { user } = useAuth();
  const allowed = canReviewTransferDisputes(user, TRANSFERS_MODE);

  useEffect(() => {
    if (!allowed) router.replace("/settings");
  }, [allowed, router]);

  if (!allowed) return null;
  return <TransferDisputes />;
}

const TABS = [
  { id: "open", label: "Abiertos" },
  { id: "resolved", label: "Resueltos" },
] as const;

function TransferDisputes() {
  const goBack = useBackNavigation("/settings");
  const [tab, setTab] = useState<"open" | "resolved">("open");
  const admin = useAdminTransferDisputes(tab);
  const cases = useMemo(() => sortDisputeCases(admin.cases), [admin.cases]);

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <header className="sticky top-0 z-30 w-full bg-bg border-b border-line">
        <div className="w-full max-w-2xl mx-auto px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3">
          <SwipeBack onBack={goBack} />
          <button
            type="button"
            onClick={goBack}
            aria-label="Volver"
            className="size-11 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">Reclamos</h1>
        </div>
        <div className="w-full max-w-2xl mx-auto px-4 relative flex" role="tablist" aria-label="Reclamos">
          <TabIndicator variant="underline" inset={16} />
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn("relative z-[1] flex-1 h-11 text-sm font-semibold transition-colors", tab === t.id ? "text-ink" : "text-ink-3")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <div className="w-full max-w-2xl mx-auto px-4 py-5 flex flex-col gap-4">
        {admin.isLoading && cases.length === 0 ? (
          <p className="m-0 text-sm text-ink-2 flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Cargando…
          </p>
        ) : admin.loadError ? (
          <div className="flex flex-col gap-3 items-start">
            <p className="m-0 text-sm text-danger" role="alert">
              {transferErrorText(admin.loadError, "No pudimos cargar los reclamos.")}
            </p>
            <Button variant="secondary" onClick={admin.refresh}>
              Reintentar
            </Button>
          </div>
        ) : cases.length === 0 ? (
          <p className="m-0 py-12 text-center text-[15px] text-ink-2">
            {tab === "open" ? "No hay reclamos abiertos." : "Todavía no hay reclamos resueltos."}
          </p>
        ) : (
          cases.map((item) => <DisputeCaseCard key={item.dispute.id} item={item} admin={admin} />)
        )}
      </div>
    </main>
  );
}

function DisputeCaseCard({ item, admin }: { item: TransferDisputeCase; admin: ReturnType<typeof useAdminTransferDisputes> }) {
  const { dispute, transfer } = item;
  const breakdown = transferBreakdown(transfer);
  const reply = replyState(dispute);
  const [note, setNote] = useState("");
  const [pending, setPending] = useState<DisputeResolution | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const noteOk = isValidResolutionNote(note);

  const ask = (resolution: DisputeResolution) => {
    setShowErrors(true);
    setError(null);
    if (noteOk) setPending(resolution);
  };
  const resolve = () => {
    if (!pending) return;
    admin
      .resolve({ transferId: transfer.id, resolution: pending, note })
      .then(() => setPending(null))
      .catch((err: unknown) => {
        setError(err);
        setPending(null);
      });
  };

  return (
    <article className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-4 text-sm">
      <header className="flex flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <p className="m-0 font-bold text-[15px] text-ink">
            {transfer.event_name || transfer.ticket_tier_name || "Transferencia"}{" "}
            <span className="label-mono text-ink-3">#{shortId(transfer.id)}</span>
          </p>
          <span className="num-mono font-semibold text-ink shrink-0">{formatMoney(breakdown.total, breakdown.currency)}</span>
        </div>
        <p className="m-0 text-xs text-ink-2">
          {[
            transfer.ticket_tier_name,
            transfer.ticketera ? ticketeraLabel(transfer.ticketera) : null,
            transfer.delivery_method === "nominal" ? "a su nombre" : transfer.delivery_method === "file" ? "por archivo" : null,
            transferStatusLabel(transfer.status, "viewer"),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="m-0 text-xs text-ink-3">
          Reclamo abierto a {formatDeadline(dispute.createdAt)} · vende #{shortId(transfer.seller_id)} · compra #
          {shortId(transfer.buyer_id)}
        </p>
      </header>

      <Statement label="Quien compró" text={dispute.reason} files={dispute.buyerEvidence} />
      {dispute.sellerReply ? (
        <Statement label="Quien vendió" text={dispute.sellerReply} files={dispute.sellerEvidence} />
      ) : (
        <p className="m-0 text-xs text-ink-2">
          {reply === "waiting"
            ? `Quien vendió puede responder hasta ${formatDeadline(dispute.sellerReplyDueAt)}.`
            : "Quien vendió no respondió a tiempo."}
        </p>
      )}

      {dispute.resolution ? (
        <div className="rounded-control border border-line bg-bg px-3.5 py-3 flex gap-3">
          {dispute.resolution === "refund" ? (
            <RotateCcw className="size-4 shrink-0 text-ink-2 mt-0.5" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="size-4 shrink-0 text-accent mt-0.5" aria-hidden="true" />
          )}
          <div className="flex flex-col gap-1">
            <p className="m-0 font-bold text-ink">{resolutionLabel(dispute.resolution)}</p>
            {dispute.resolutionNote && <p className="m-0 text-ink-2 whitespace-pre-wrap">{dispute.resolutionNote}</p>}
            {dispute.resolvedAt && (
              <p className="m-0 text-xs text-ink-3">
                Resuelto a {formatDeadline(dispute.resolvedAt)}
                {dispute.resolvedBy ? ` · #${shortId(dispute.resolvedBy)}` : ""}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <label className="flex flex-col gap-1.5">
            <span className="text-[13px] font-bold text-ink">Motivo de la decisión</span>
            <span className="text-xs text-ink-2">Queda registrado y lo ven las dos partes.</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={RESOLUTION_NOTE_MAX}
              rows={3}
              className="w-full rounded-control bg-bg border border-line-strong px-3.5 py-3 text-[15px] text-ink placeholder:text-ink-3 outline-none focus:border-accent resize-y"
              placeholder="Por ejemplo: el QR ya estaba usado según la ticketera."
              aria-invalid={showErrors && !noteOk}
            />
          </label>
          {showErrors && !noteOk && (
            <p className="m-0 text-xs text-danger" role="alert">
              Escribí el motivo.
            </p>
          )}
          {error != null && (
            <p className="m-0 text-sm text-danger" role="alert">
              {transferErrorText(error, "No se pudo resolver el reclamo. Probá de nuevo.")}
            </p>
          )}
          {reply === "waiting" && (
            <p className="m-0 text-xs text-ink-2 flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 text-danger" aria-hidden="true" /> Quien vendió todavía puede responder.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="danger" onClick={() => ask("refund")} disabled={admin.isResolving}>
              Devolver el pago
            </Button>
            <Button variant="secondary" onClick={() => ask("release")} disabled={admin.isResolving}>
              Cerrar a favor de quien vendió
            </Button>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={pending !== null}
        onClose={() => setPending(null)}
        title={pending === "refund" ? "¿Devolver el pago?" : "¿Cerrar a favor de quien vendió?"}
        message={pending ? resolutionEffect(pending) : ""}
        confirmText={pending === "refund" ? "Devolver" : "Cerrar"}
        variant={pending === "refund" ? "danger" : "default"}
        isLoading={admin.isResolving}
        onConfirm={resolve}
      />
    </article>
  );
}

function Statement({ label, text, files }: { label: string; text: string; files: string[] }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="label-mono text-ink-3">{label}</span>
      <p className="m-0 text-ink whitespace-pre-wrap break-words">{text}</p>
      {files.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {files.map((url, index) => (
            <button
              key={url}
              type="button"
              onClick={() => openFileUrl(url)}
              className="h-8 px-3 rounded-full border border-line bg-surface-2 text-xs text-ink-2 inline-flex items-center gap-1.5 hover:text-ink"
            >
              <Paperclip className="size-3.5" aria-hidden="true" /> Archivo {index + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
