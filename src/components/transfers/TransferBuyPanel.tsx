"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useKycGate } from "@/context/KycGateContext";
import { transferErrorText, type useTransfer } from "@/hooks/useTransfers";
import { formatCountdown, formatMoney, reservationSecondsLeft, transferBreakdown, type TransferRole } from "@/lib/transfers";
import { CONFIRMING_SLOW_MS, buyPhase, buyRules, confirmingText, type CheckoutReturn } from "@/lib/transferBuy";
import { ticketeraLabel } from "@/lib/transferSell";
import type { Transfer } from "@/services/transfers";
import { cn } from "@/lib/utils";

interface Props {
  transfer: Transfer;
  role: TransferRole;
  actions: ReturnType<typeof useTransfer>;
  /** `?status=` de la vuelta del checkout, leído una vez al entrar. */
  checkoutReturn: CheckoutReturn | null;
}

/** Hora actual que se actualiza cada segundo mientras `enabled` (el contador de la reserva). */
function useNow(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}

/**
 * Comprar (W4): desglose y reglas → "Comprar" (reserva 15 min) → "Pagar con Mercado Pago" (fuera de la WebView) →
 * "Confirmando el pago…" hasta que el webhook la pasa a PAID. Lo que sigue al pago (entrega, confirmar) es W5.
 */
export function TransferBuyPanel({ transfer, role, actions, checkoutReturn }: Props) {
  const { requireKyc, handleKycError } = useKycGate();
  const reserving = transfer.status === "RESERVED" && role === "buyer";
  const now = useNow(reserving);
  const secondsLeft = reservationSecondsLeft(transfer.reserved_until, now);
  const phase = buyPhase({ status: transfer.status, role, secondsLeft, checkoutReturn });

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (phase !== "confirming") return;
    const timer = setTimeout(() => setSlow(true), CONFIRMING_SLOW_MS);
    return () => clearTimeout(timer);
  }, [phase]);

  if (!phase) return null;
  const breakdown = transferBreakdown(transfer);
  const ticketera = ticketeraLabel(transfer.ticketera);

  const reserve = () =>
    requireKyc(() => {
      actions.reserve(undefined).catch((error: unknown) => handleKycError(error));
    });
  const pay = () => {
    actions.pay(undefined).catch((error: unknown) => handleKycError(error));
  };

  return (
    <section className="flex flex-col gap-4" aria-label="Comprar la entrada">
      <div className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-2 text-sm">
        {transfer.ticket_tier_name && <p className="m-0 font-bold text-[15px] text-ink">{transfer.ticket_tier_name}</p>}
        <Row label="Entrada" value={formatMoney(breakdown.price, breakdown.currency)} />
        <Row label="Cargo de servicio" value={formatMoney(breakdown.serviceFee, breakdown.currency)} />
        <div className="h-px bg-line my-1" />
        <Row label="Total" value={formatMoney(breakdown.total, breakdown.currency)} strong />
        {transfer.face_value != null && transfer.face_value > 0 && (
          <p className="m-0 text-xs text-ink-2">
            En la ticketera salió {formatMoney(transfer.face_value, breakdown.currency)}. En root nunca se revende más caro.
          </p>
        )}
      </div>

      {/* Ticketera sin comprobante (Entraste): solo se vio una captura de la compra. */}
      {transfer.proof_verified === false && (
        <div className="flex gap-2.5 rounded-card border border-amber-400/30 bg-amber-400/10 p-3.5 text-[13px]">
          <AlertTriangle className="size-4 shrink-0 text-amber-300 mt-0.5" aria-hidden="true" />
          <p className="m-0 text-ink-2">
            <span className="font-semibold text-amber-300">Comprobante sin verificar. </span>
            {ticketera || "La ticketera"} no da comprobante de compra: revisamos una captura, que no se puede comprobar. Si
            la entrada no funciona, reclamás y te devolvemos el total.
          </p>
        </div>
      )}

      {(phase === "buy" || phase === "pay") && (
        <ul className="m-0 p-0 list-none flex flex-col gap-2.5 text-[13px] text-ink-2">
          {buyRules(transfer, ticketera).map((rule) => (
            <li key={rule} className="flex gap-2.5">
              <ShieldCheck className="size-4 shrink-0 text-accent mt-0.5" aria-hidden="true" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      )}

      {phase === "buy" && (
        <>
          <ErrorText error={actions.reserveError} fallback="No se pudo reservar la entrada. Probá de nuevo." />
          <Button size="full" onClick={reserve} disabled={actions.isReserving}>
            {actions.isReserving ? <Loader2 className="size-4 animate-spin" aria-label="Reservando" /> : `Comprar por ${formatMoney(breakdown.total, breakdown.currency)}`}
          </Button>
          <p className="m-0 text-xs text-ink-3 text-center">La reservamos 15 minutos para que pagues con Mercado Pago.</p>
        </>
      )}

      {phase === "pay" && (
        <>
          <div className="flex items-center justify-between gap-3 rounded-control border border-accent/40 bg-accent/10 px-3.5 py-3" role="timer" aria-live="off">
            <span className="flex items-center gap-2 text-sm text-ink">
              <Clock className="size-4 text-accent" aria-hidden="true" /> Reservada para vos
            </span>
            <span className="num-mono text-[17px] font-semibold text-ink">{formatCountdown(secondsLeft)}</span>
          </div>
          {checkoutReturn === "failure" && (
            <Notice tone="error" title="El pago no salió">
              No se cobró nada. Podés intentar de nuevo mientras dure la reserva.
            </Notice>
          )}
          <ErrorText error={actions.payError} fallback="No pudimos abrir Mercado Pago. Probá de nuevo." />
          <Button size="full" onClick={pay} disabled={actions.isPaying}>
            {actions.isPaying ? <Loader2 className="size-4 animate-spin" aria-label="Abriendo Mercado Pago" /> : "Pagar con Mercado Pago"}
          </Button>
        </>
      )}

      {phase === "confirming" && (
        <Notice tone="wait" title={confirmingText(checkoutReturn, slow).title}>
          {confirmingText(checkoutReturn, slow).body}
        </Notice>
      )}

      {phase === "expired" && (
        <Notice tone="error" title="Se venció la reserva">
          Si la entrada sigue publicada, en unos segundos vas a poder comprarla de nuevo.
        </Notice>
      )}

      {phase === "taken" && (
        <Notice tone="muted" title="Ya no está disponible">
          Otra persona la reservó o la compró. Si no paga a tiempo, vuelve a estar publicada.
        </Notice>
      )}

      {phase === "paid" && transfer.status === "PAID" && (
        <Notice tone="success" title="¡Pago confirmado!">
          Ya avisamos a quien vende. Tiene 24 horas (o hasta 6 horas antes del evento) para entregarte la entrada; si no, te
          devolvemos el total.
        </Notice>
      )}
    </section>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={strong ? "font-bold text-ink" : "text-ink-2"}>{label}</span>
      <span className={cn("num-mono", strong ? "font-bold text-ink text-[17px]" : "text-ink")}>{value}</span>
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

function Notice({ tone, title, children }: { tone: "success" | "error" | "wait" | "muted"; title: string; children: React.ReactNode }) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "wait" ? Loader2 : AlertTriangle;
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
          tone === "wait" && "text-accent animate-spin",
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
