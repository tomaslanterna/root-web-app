"use client";

import { ChevronLeft } from "lucide-react";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { usePaymentAccount } from "@/hooks/useTransfers";
import { SwipeBack } from "@/components/ui/SwipeBack";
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
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">Cobros</h1>
        </div>
      </header>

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
    </main>
  );
}
