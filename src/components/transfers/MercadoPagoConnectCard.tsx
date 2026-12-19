"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Wallet } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/Modal";
import { transferErrorText, type usePaymentAccount } from "@/hooks/useTransfers";
import { connectOutcomeMessage, type MercadoPagoConnectOutcome } from "@/lib/mercadoPagoConnect";
import { cn } from "@/lib/utils";

type PaymentAccountHook = ReturnType<typeof usePaymentAccount>;

interface Props {
  payment: PaymentAccountHook;
  /** Resultado de la vuelta de Mercado Pago (`?mp=`), para el mensaje de arriba. */
  outcome?: MercadoPagoConnectOutcome | null;
  /** En la pantalla de cobros se puede desconectar; en "Vender" no. */
  allowDisconnect?: boolean;
}

const COUNTRY_NAMES: Record<string, string> = { UY: "Uruguay", AR: "Argentina", BR: "Brasil" };

/**
 * Estado de la cuenta de Mercado Pago del vendedor y el botón para conectarla. Las transfers se cobran a nombre del
 * vendedor (Mercado Pago Split): root nunca tiene la plata, solo se queda con el cargo de servicio.
 */
export function MercadoPagoConnectCard({ payment, outcome, allowDisconnect = false }: Props) {
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const { account, state, isLoading } = payment;
  const loadError = payment.loadError != null;
  const message = outcome ? connectOutcomeMessage(outcome) : null;
  // Si dice "conectado" pero el backend todavía no lo ve, manda el backend: no se muestra el éxito.
  const showMessage = message && !(message.tone === "success" && state !== "active");

  const connect = () => {
    void payment.connect(undefined).catch(() => undefined);
  };
  const disconnect = async () => {
    try {
      await payment.disconnect(undefined);
    } catch {
      // Queda en payment.disconnectError.
    } finally {
      setConfirmingDisconnect(false);
    }
  };

  return (
    <section className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-4">
      {showMessage && (
        <div
          role={message.tone === "error" ? "alert" : "status"}
          className={cn(
            "rounded-control px-3.5 py-3 text-sm flex gap-2.5",
            message.tone === "success" ? "bg-accent/10 text-ink" : "bg-[rgba(255,138,128,0.08)] text-ink",
          )}
        >
          {message.tone === "success" ? (
            <CheckCircle2 className="size-5 shrink-0 text-accent" aria-hidden="true" />
          ) : (
            <AlertTriangle className="size-5 shrink-0 text-danger" aria-hidden="true" />
          )}
          <div>
            <p className="m-0 font-bold">{message.title}</p>
            <p className="m-0 text-ink-2">{message.body}</p>
          </div>
        </div>
      )}

      <div className="flex items-start gap-3.5">
        <div className="p-2.5 bg-accent/10 rounded-control text-accent shrink-0">
          <Wallet className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 font-bold text-[15px] text-ink">Mercado Pago</h2>
          {isLoading ? (
            <p className="m-0 text-sm text-ink-2 flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Consultando tu cuenta…
            </p>
          ) : loadError && !account ? (
            <p className="m-0 text-sm text-danger" role="alert">
              {transferErrorText(payment.loadError, "No pudimos consultar tu cuenta. Revisá tu conexión.")}
            </p>
          ) : state === "active" ? (
            <p className="m-0 text-sm text-ink-2">
              Conectada{account?.country ? ` (${COUNTRY_NAMES[account.country] ?? account.country})` : ""}. Lo que
              vendas se cobra directo en tu cuenta.
              {account && !account.live_mode && " Modo de prueba."}
            </p>
          ) : state === "reconnect" ? (
            <p className="m-0 text-sm text-ink-2">
              Mercado Pago cortó la conexión. Volvé a conectarla para seguir cobrando tus transfers.
            </p>
          ) : state === "wrong_country" ? (
            <p className="m-0 text-sm text-ink-2">
              Conectaste una cuenta de {COUNTRY_NAMES[account?.country ?? ""] ?? "otro país"}. Por ahora solo se cobra con
              cuentas de Uruguay.
            </p>
          ) : (
            <p className="m-0 text-sm text-ink-2">
              Para vender entradas conectá tu cuenta. Cobrás el precio entero en tu Mercado Pago; quien compra paga
              aparte el cargo de servicio.
            </p>
          )}
        </div>
      </div>

      {!isLoading && state !== "active" && (state !== null || !loadError) && (
        <Button onClick={connect} disabled={payment.isConnecting} size="full">
          {payment.isConnecting ? (
            <Loader2 className="size-4 animate-spin" aria-label="Abriendo Mercado Pago" />
          ) : state === "none" || state === null ? (
            "Conectar Mercado Pago"
          ) : (
            "Volver a conectar"
          )}
        </Button>
      )}
      {!isLoading && loadError && !account && (
        <Button variant="secondary" onClick={payment.refresh} size="full">
          Reintentar
        </Button>
      )}
      {payment.connectError && (
        <p className="m-0 text-sm text-danger" role="alert">
          {transferErrorText(payment.connectError, "No se pudo abrir Mercado Pago. Probá de nuevo.")}
        </p>
      )}

      {allowDisconnect && account?.connected && (
        <>
          <Button variant="ghost" size="sm" onClick={() => setConfirmingDisconnect(true)} disabled={payment.isDisconnecting}>
            Desconectar Mercado Pago
          </Button>
          {payment.disconnectError && (
            <p className="m-0 text-sm text-danger" role="alert">
              {transferErrorText(payment.disconnectError, "No se pudo desconectar. Probá de nuevo.")}
            </p>
          )}
          <ConfirmModal
            isOpen={confirmingDisconnect}
            onClose={() => setConfirmingDisconnect(false)}
            onConfirm={disconnect}
            title="¿Desconectar Mercado Pago?"
            message="No vas a poder publicar entradas hasta que la vuelvas a conectar. Si tenés transfers en curso, no se puede."
            confirmText="Desconectar"
            cancelText="Cancelar"
            isLoading={payment.isDisconnecting}
            variant="danger"
          />
        </>
      )}
    </section>
  );
}
