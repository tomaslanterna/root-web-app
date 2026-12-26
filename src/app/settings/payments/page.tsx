"use client";

import { useBackNavigation } from "@/hooks/useBackNavigation";
import { usePaymentAccount } from "@/hooks/useTransfers";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { TransfersGate } from "@/components/transfers/TransfersGate";
import { MercadoPagoConnectCard } from "@/components/transfers/MercadoPagoConnectCard";

/**
 * /settings/payments: la cuenta de Mercado Pago con la que se cobran las transfers de entradas. La abre la fila de
 * Ajustes y el aviso `payments.reconnect`. Solo quien puede usar transferencias (por ahora, ADMIN).
 */
export default function PaymentsSettingsPage() {
  return (
    <TransfersGate>
      <PaymentsSettings />
    </TransfersGate>
  );
}

function PaymentsSettings() {
  const goBack = useBackNavigation("/settings");
  const payment = usePaymentAccount();

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <ScreenHeader title="Cobros" onBack={goBack} />

      <div className="relative flex flex-1 flex-col">
        <div className="w-full max-w-2xl mx-auto px-4 py-5 flex flex-col gap-5">
          <MercadoPagoConnectCard payment={payment} allowDisconnect />

          <section className="flex flex-col gap-2.5 text-sm text-ink-2">
            <h2 className="m-0 text-[13px] font-bold uppercase tracking-wide text-ink-3">Cómo funciona</h2>
            <p className="m-0">
              Cuando vendés una entrada en root, quien compra paga con Mercado Pago y la plata entra directo en tu cuenta.
              root nunca tiene tu plata.
            </p>
            <p className="m-0">
              Recibís el precio que pusiste, entero. El cargo de servicio lo paga quien compra, aparte.
            </p>
            <p className="m-0">
              Si no entregás la entrada a tiempo, o si un reclamo termina a favor de quien compró, el pago se le devuelve
              desde tu cuenta.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
