"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, FileText, Loader2, Paperclip, RotateCcw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/Modal";
import { transferErrorText, useTransferDispute, type useTransfer } from "@/hooks/useTransfers";
import { openExternalUrl } from "@/lib/externalBrowser";
import { DISPUTE_MAX_CHARS, DISPUTE_MAX_FILES, DISPUTE_MIN_CHARS, formatMoney, isValidDisputeText, transferBreakdown, type TransferRole } from "@/lib/transfers";
import { afterPayPhase, deliveryInstructions, deliveryNeedsFile, formatDeadline } from "@/lib/transferAfterPay";
import { proofFileProblem, ticketeraLabel } from "@/lib/transferSell";
import type { Transfer, TransferDispute } from "@/services/transfers";
import { cn } from "@/lib/utils";

interface Props {
  transfer: Transfer;
  role: TransferRole;
  actions: ReturnType<typeof useTransfer>;
}

/**
 * Después del pago (W5): quien vende entrega (archivo o "ya la transferí"); quien compra ve la entrada, confirma que
 * entró bien o reclama con evidencia; quien vende responde el reclamo; y el estado final (completada, devuelta).
 */
export function TransferAfterPayPanel({ transfer, role, actions }: Props) {
  const disputed = transfer.status === "DISPUTED" || transfer.status === "REFUNDED" || transfer.status === "COMPLETED";
  const disputeState = useTransferDispute(transfer.id, disputed && role !== "viewer");
  const phase = afterPayPhase(transfer, role, disputeState.dispute);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [claiming, setClaiming] = useState(false);

  if (!phase) return null;
  const breakdown = transferBreakdown(transfer);
  const ticketera = ticketeraLabel(transfer.ticketera);
  const dispute = disputeState.dispute;

  return (
    <section className="flex flex-col gap-4" aria-label="Estado de la transferencia">
      {phase === "deliver" && (
        <DeliverForm transfer={transfer} ticketera={ticketera} actions={actions} />
      )}

      {phase === "delivered" && (
        <Notice tone="success" title="Entrada entregada">
          Le avisamos a quien te la compró.{" "}
          {transfer.auto_complete_at
            ? `Si no reclama antes de ${formatDeadline(transfer.auto_complete_at)}, la venta se cierra sola.`
            : "Si no reclama, la venta se cierra sola después del evento."}
        </Notice>
      )}

      {phase === "wait_delivery" && (
        <Notice tone="wait" title="Esperando la entrada">
          {transfer.delivery_due_at
            ? `Quien vende tiene hasta ${formatDeadline(transfer.delivery_due_at)} para entregártela.`
            : "Quien vende tiene 24 horas (o hasta 6 horas antes del evento) para entregártela."}{" "}
          Si no lo hace, te devolvemos {formatMoney(breakdown.total, breakdown.currency)}.
        </Notice>
      )}

      {(phase === "check_ticket" || phase === "claim_closed") && (
        <>
          <TicketAccess transfer={transfer} ticketera={ticketera} />
          {phase === "check_ticket" && !claiming && (
            <>
              <ErrorText error={actions.confirmError} fallback="No se pudo confirmar. Probá de nuevo." />
              <Button size="full" onClick={() => setConfirmOpen(true)}>
                <CheckCircle2 className="size-4" aria-hidden="true" /> Entré bien
              </Button>
              <Button variant="secondary" size="full" onClick={() => setClaiming(true)}>
                <AlertTriangle className="size-4" aria-hidden="true" /> Tengo un problema con la entrada
              </Button>
              {transfer.auto_complete_at && (
                <p className="m-0 text-xs text-ink-2 text-center">
                  Podés reclamar hasta {formatDeadline(transfer.auto_complete_at)}. Después la venta se cierra sola.
                </p>
              )}
            </>
          )}
          {phase === "check_ticket" && claiming && (
            <EvidenceForm
              title="¿Qué pasó?"
              hint="Contá qué pasó (por ejemplo, el QR no funcionó en la puerta) y sumá capturas si tenés."
              submitLabel="Enviar reclamo"
              isSending={disputeState.isOpening}
              error={disputeState.openError}
              onCancel={() => setClaiming(false)}
              onSubmit={async (text, files) => {
                await disputeState.openDispute({ reason: text, files });
                setClaiming(false);
                actions.refresh();
              }}
            />
          )}
          {phase === "claim_closed" && (
            <p className="m-0 text-xs text-ink-2">Ya pasó el plazo para reclamar. La venta se cierra en unos minutos.</p>
          )}
        </>
      )}

      {(phase === "dispute_reply" || phase === "dispute_waiting") && (
        <>
          <DisputeSummary dispute={dispute} role={role} isLoading={disputeState.isLoading} />
          {phase === "dispute_reply" && (
            <EvidenceForm
              title="Tu respuesta"
              hint={`Respondé una sola vez${dispute?.sellerReplyDueAt ? `, hasta ${formatDeadline(dispute.sellerReplyDueAt)}` : ""}. Sumá capturas de la transferencia o de la compra si tenés.`}
              submitLabel="Enviar respuesta"
              isSending={disputeState.isReplying}
              error={disputeState.replyError}
              onSubmit={async (text, files) => {
                await disputeState.replyDispute({ reply: text, files });
              }}
            />
          )}
        </>
      )}

      {phase === "completed" && (
        <Notice tone="success" title="Transferencia completada">
          {role === "seller"
            ? `Vendiste la entrada. Recibiste ${formatMoney(breakdown.price, breakdown.currency)} en Mercado Pago.`
            : "Listo. ¡Que disfrutes el evento!"}
          {dispute?.resolution === "release" && " El reclamo se cerró a favor de quien vendió."}
        </Notice>
      )}

      {phase === "refunded" && (
        <Notice tone="muted" title="Pago devuelto" icon={RotateCcw}>
          {role === "buyer"
            ? `Te devolvimos ${formatMoney(breakdown.total, breakdown.currency)} por Mercado Pago. Puede tardar unos días en verse, según cómo pagaste.`
            : `Se le devolvió el pago a quien compró, desde tu cuenta de Mercado Pago (${formatMoney(breakdown.price, breakdown.currency)}).`}
          {dispute?.resolutionNote ? ` Motivo: ${dispute.resolutionNote}` : ""}
        </Notice>
      )}

      {phase === "chargeback" && (
        <Notice tone="error" title="Pago desconocido">
          {role === "seller"
            ? "Quien pagó desconoció el pago ante su banco o tarjeta. El equipo de root lo está revisando con Mercado Pago."
            : "Desconociste el pago ante tu banco o tarjeta. El equipo de root lo está revisando con Mercado Pago."}
        </Notice>
      )}

      <ConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="¿Entraste bien?"
        message="Al confirmar se cierra la venta y ya no vas a poder reclamar."
        confirmText="Sí, entré bien"
        isLoading={actions.isConfirming}
        onConfirm={() => {
          actions
            .confirm(undefined)
            .then(() => setConfirmOpen(false))
            .catch(() => setConfirmOpen(false));
        }}
      />
    </section>
  );
}

function DeliverForm({ transfer, ticketera, actions }: { transfer: Transfer; ticketera: string; actions: ReturnType<typeof useTransfer> }) {
  const needsFile = deliveryNeedsFile(transfer.delivery_method);
  const [file, setFile] = useState<File | null>(null);
  const [done, setDone] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const fileProblem = file ? proofFileProblem(file) : needsFile ? "Subí la entrada." : null;
  const missing = needsFile ? fileProblem : !done ? "Confirmá que ya la transferiste." : fileProblem;

  const submit = () => {
    setShowErrors(true);
    if (missing) return;
    actions.deliver(file).catch(() => undefined);
  };

  return (
    <div className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="m-0 text-[15px] font-bold text-ink flex items-center gap-2">
          <Clock className="size-4 text-accent" aria-hidden="true" /> Entregá la entrada
        </p>
        <p className="m-0 text-[13px] text-ink-2">
          {transfer.delivery_due_at
            ? `Tenés hasta ${formatDeadline(transfer.delivery_due_at)}. Si no, se le devuelve el pago desde tu cuenta de Mercado Pago.`
            : "Tenés 24 horas (o hasta 6 horas antes del evento). Si no, se le devuelve el pago desde tu cuenta de Mercado Pago."}
        </p>
      </div>
      <ol className="m-0 pl-5 flex flex-col gap-1.5 text-[13px] text-ink-2">
        {deliveryInstructions(transfer.delivery_method, ticketera).map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>

      {!needsFile && (
        <label className="flex items-start gap-3 text-sm text-ink cursor-pointer">
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} className="accent-[var(--color-accent)] size-4 mt-0.5" />
          Ya la transferí a su nombre en {ticketera || "la ticketera"}
        </label>
      )}

      <FilePicker
        files={file ? [file] : []}
        max={1}
        label={needsFile ? "Subir la entrada (foto o PDF)" : "Sumar una captura (opcional)"}
        onChange={(files) => setFile(files[0] ?? null)}
      />

      {showErrors && missing && (
        <p className="m-0 text-xs text-danger" role="alert">
          {missing}
        </p>
      )}
      <ErrorText error={actions.deliverError} fallback="No se pudo marcar como entregada. Probá de nuevo." />
      <Button size="full" onClick={submit} disabled={actions.isDelivering}>
        {actions.isDelivering ? <Loader2 className="size-4 animate-spin" aria-label="Enviando" /> : "Marcar como entregada"}
      </Button>
    </div>
  );
}

function TicketAccess({ transfer, ticketera }: { transfer: Transfer; ticketera: string }) {
  if (transfer.ticket_file_url) {
    const url = transfer.ticket_file_url;
    return (
      <div className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-3">
        <p className="m-0 text-[15px] font-bold text-ink">Tu entrada</p>
        <p className="m-0 text-[13px] text-ink-2">Guardala en el teléfono: el link vence en un rato (volvé a esta pantalla para otro).</p>
        <Button variant="secondary" size="full" onClick={() => void openExternalUrl(url).catch(() => undefined)}>
          <ExternalLink className="size-4" aria-hidden="true" /> Ver la entrada
        </Button>
      </div>
    );
  }
  return (
    <Notice tone="success" title="Entrada enviada">
      {transfer.delivery_method === "nominal"
        ? `Quien vende dice que te la pasó a tu nombre. Revisá tu cuenta de ${ticketera || "la ticketera"}.`
        : "Quien vende marcó la entrada como enviada."}
    </Notice>
  );
}

function DisputeSummary({ dispute, role, isLoading }: { dispute: TransferDispute | null | undefined; role: TransferRole; isLoading: boolean }) {
  if (isLoading && !dispute) {
    return (
      <p className="m-0 text-sm text-ink-2 flex items-center gap-2">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Cargando el reclamo…
      </p>
    );
  }
  if (!dispute) {
    return (
      <Notice tone="error" title="Reclamo abierto">
        El equipo de root lo está revisando.
      </Notice>
    );
  }
  return (
    <div className="rounded-card bg-surface border border-danger/30 p-4.5 flex flex-col gap-3 text-sm">
      <p className="m-0 font-bold text-ink flex items-center gap-2">
        <AlertTriangle className="size-4 text-danger" aria-hidden="true" /> Reclamo abierto
      </p>
      <Quote label={role === "buyer" ? "Tu reclamo" : "Qué dice quien compró"} text={dispute.reason} files={dispute.buyerEvidence} />
      {dispute.sellerReply ? (
        <Quote label={role === "seller" ? "Tu respuesta" : "Qué responde quien vendió"} text={dispute.sellerReply} files={dispute.sellerEvidence} />
      ) : (
        <p className="m-0 text-[13px] text-ink-2">
          {role === "seller"
            ? "Todavía no respondiste."
            : `Quien vendió puede responder${dispute.sellerReplyDueAt ? ` hasta ${formatDeadline(dispute.sellerReplyDueAt)}` : ""}.`}
        </p>
      )}
      <p className="m-0 text-[13px] text-ink-2">
        El equipo de root revisa las dos partes y decide si se devuelve el pago o se cierra la venta. Te avisamos.
      </p>
    </div>
  );
}

function Quote({ label, text, files }: { label: string; text: string; files: string[] }) {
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
              onClick={() => void openExternalUrl(url).catch(() => undefined)}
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

interface EvidenceFormProps {
  title: string;
  hint: string;
  submitLabel: string;
  isSending: boolean;
  error: unknown;
  onSubmit: (text: string, files: File[]) => Promise<void>;
  onCancel?: () => void;
}

function EvidenceForm({ title, hint, submitLabel, isSending, error, onSubmit, onCancel }: EvidenceFormProps) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const textOk = isValidDisputeText(text);
  const fileError = files.map((f) => proofFileProblem(f)).find(Boolean) ?? null;

  const submit = () => {
    setShowErrors(true);
    if (!textOk || fileError) return;
    onSubmit(text, files).catch(() => undefined);
  };

  return (
    <div className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-3">
      <label className="flex flex-col gap-2">
        <span className="text-[15px] font-bold text-ink">{title}</span>
        <span className="text-[13px] text-ink-2">{hint}</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={DISPUTE_MAX_CHARS}
          rows={4}
          className="w-full rounded-control bg-bg border border-line-strong px-3.5 py-3 text-[15px] text-ink placeholder:text-ink-3 outline-none focus:border-accent resize-y"
          placeholder="Escribí acá…"
          aria-invalid={showErrors && !textOk}
        />
      </label>
      {showErrors && !textOk && (
        <p className="m-0 text-xs text-danger" role="alert">
          Escribí entre {DISPUTE_MIN_CHARS} y {DISPUTE_MAX_CHARS} caracteres.
        </p>
      )}
      <FilePicker files={files} max={DISPUTE_MAX_FILES} label="Sumar capturas o PDF (opcional)" onChange={setFiles} />
      {showErrors && fileError && (
        <p className="m-0 text-xs text-danger" role="alert">
          {fileError}
        </p>
      )}
      <ErrorText error={error} fallback="No se pudo enviar. Probá de nuevo." />
      <Button size="full" onClick={submit} disabled={isSending}>
        {isSending ? <Loader2 className="size-4 animate-spin" aria-label="Enviando" /> : submitLabel}
      </Button>
      {onCancel && (
        <Button variant="ghost" size="full" onClick={onCancel} disabled={isSending}>
          Cancelar
        </Button>
      )}
    </div>
  );
}

function FilePicker({ files, max, label, onChange }: { files: File[]; max: number; label: string; onChange: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        multiple={max > 1}
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          onChange([...files, ...picked].slice(0, max));
          e.target.value = "";
        }}
      />
      {files.map((file, index) => (
        <div key={`${file.name}-${index}`} className="flex items-center gap-3 rounded-control border border-line bg-bg px-3.5 py-2.5">
          <FileText className="size-4 text-accent shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0 text-sm text-ink truncate">{file.name}</span>
          <button
            type="button"
            onClick={() => onChange(files.filter((_, i) => i !== index))}
            aria-label={`Sacar ${file.name}`}
            className="size-8 rounded-full flex items-center justify-center text-ink-2 hover:bg-surface-2"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
      {files.length < max && (
        <Button variant="secondary" size="full" onClick={() => input.current?.click()}>
          <Upload className="size-4" aria-hidden="true" /> {label}
        </Button>
      )}
    </div>
  );
}

function ErrorText({ error, fallback }: { error: unknown; fallback: string }) {
  if (!error) return null;
  return (
    <p className="m-0 text-sm text-danger" role="alert">
      {transferErrorText(error, fallback)}
    </p>
  );
}

function Notice({
  tone,
  title,
  icon,
  children,
}: {
  tone: "success" | "error" | "wait" | "muted";
  title: string;
  icon?: typeof CheckCircle2;
  children: React.ReactNode;
}) {
  const Icon = icon ?? (tone === "success" ? CheckCircle2 : tone === "wait" ? Clock : AlertTriangle);
  return (
    <div
      className={cn(
        "rounded-control border px-3.5 py-3 flex gap-3",
        tone === "success" && "border-accent/40 bg-accent/10",
        tone === "error" && "border-danger/40 bg-danger/10",
        (tone === "wait" || tone === "muted") && "border-line bg-surface",
      )}
      role={tone === "error" ? "alert" : "status"}
    >
      <Icon
        className={cn(
          "size-5 shrink-0 mt-0.5",
          tone === "success" && "text-accent",
          tone === "error" && "text-danger",
          tone === "wait" && "text-accent",
          tone === "muted" && "text-ink-3",
        )}
        aria-hidden="true"
      />
      <div className="flex flex-col gap-1">
        <p className="m-0 text-sm font-bold text-ink">{title}</p>
        <p className="m-0 text-[13px] text-ink-2">{children}</p>
      </div>
    </div>
  );
}
