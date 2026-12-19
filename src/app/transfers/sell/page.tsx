"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronLeft, Ticket } from "lucide-react";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { usePaymentAccount } from "@/hooks/useTransfers";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { MercadoPagoConnectCard } from "@/components/transfers/MercadoPagoConnectCard";
import { MERCADO_PAGO_RETURN_PATH, parseConnectOutcome } from "@/lib/mercadoPagoConnect";
import { cn } from "@/lib/utils";

/**
 * /transfers/sell: vender una entrada. Primer paso, la cuenta de Mercado Pago (W2); acá vuelve el backend después
 * de autorizar (`?mp=connected|denied|expired|taken|error`). El resto de los pasos (evento, tanda, precio,
 * comprobante) es W3.
 */
export default function SellTransferPage() {
  return (
    <Suspense fallback={null}>
      <SellTransfer />
    </Suspense>
  );
}

function SellTransfer() {
  const goBack = useBackNavigation("/transfers");
  const params = useSearchParams();
  // El resultado de la vuelta solo elige el mensaje; se lee una vez y se saca de la URL (recargar no lo repite).
  const [outcome] = useState(() => parseConnectOutcome(params.get("mp")));
  const payment = usePaymentAccount();
  const connected = payment.state === "active";

  useEffect(() => {
    if (params.get("mp") === null) return;
    // null y no el state de Next: si no, el router se entera y vuelve a renderizar con la URL vieja.
    window.history.replaceState(null, "", MERCADO_PAGO_RETURN_PATH);
  }, [params]);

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
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">Vender una entrada</h1>
        </div>
      </header>

      <ol className="w-full max-w-2xl mx-auto px-4 py-5 flex flex-col gap-4 list-none m-0">
        <li className="flex flex-col gap-3">
          <StepTitle number={1} done={connected}>
            Dónde cobrás
          </StepTitle>
          <MercadoPagoConnectCard payment={payment} outcome={outcome} />
        </li>
        <li className="flex flex-col gap-3">
          <StepTitle number={2} done={false} muted={!connected}>
            Tu entrada
          </StepTitle>
          <div
            className={cn(
              "rounded-card border border-line p-4.5 flex items-center gap-3.5 text-sm",
              connected ? "bg-surface text-ink-2" : "bg-transparent text-ink-3",
            )}
          >
            <Ticket className="size-5 shrink-0" aria-hidden="true" />
            <p className="m-0">
              {connected
                ? "Elegir el evento, la tanda y el precio llega en la próxima versión."
                : "Primero conectá Mercado Pago."}
            </p>
          </div>
        </li>
      </ol>
    </main>
  );
}

function StepTitle({ number, done, muted = false, children }: { number: number; done: boolean; muted?: boolean; children: string }) {
  return (
    <h2 className={cn("m-0 flex items-center gap-2.5 text-[15px] font-bold", muted ? "text-ink-3" : "text-ink")}>
      <span
        className={cn(
          "size-6 rounded-full flex items-center justify-center text-[12px] num-mono",
          done ? "bg-accent text-on-accent" : "border border-line-strong",
        )}
        aria-hidden="true"
      >
        {done ? <Check className="size-3.5" /> : number}
      </span>
      {children}
    </h2>
  );
}
