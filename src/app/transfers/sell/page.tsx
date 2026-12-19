"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, ChevronLeft, ShieldCheck, Ticket } from "lucide-react";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { usePaymentAccount } from "@/hooks/useTransfers";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { MercadoPagoConnectCard } from "@/components/transfers/MercadoPagoConnectCard";
import { SellTicketForm } from "@/components/transfers/SellTicketForm";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { useKycGate } from "@/context/KycGateContext";
import { MERCADO_PAGO_RETURN_PATH, parseConnectOutcome } from "@/lib/mercadoPagoConnect";
import { cn } from "@/lib/utils";

/**
 * /transfers/sell: vender una entrada. Primer paso, la cuenta de Mercado Pago (W2); acá vuelve el backend después
 * de autorizar (`?mp=connected|denied|expired|taken|error`). Segundo, la entrada (W3, `SellTicketForm`), con la
 * identidad verificada (el backend la exige para subir el comprobante y publicar). `?event=<id o slug>` llega con
 * el evento ya elegido.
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
  const [initialEvent] = useState(() => params.get("event")?.trim() || null);
  const payment = usePaymentAccount();
  const connected = payment.state === "active";
  const { user } = useAuth();
  const { openKycSheet } = useKycGate();
  const verified = Boolean(user?.isKycVerified);

  useEffect(() => {
    if (params.get("mp") === null) return;
    // null y no el state de Next: si no, el router se entera y vuelve a renderizar con la URL vieja.
    const event = params.get("event");
    window.history.replaceState(null, "", event ? `${MERCADO_PAGO_RETURN_PATH}?event=${encodeURIComponent(event)}` : MERCADO_PAGO_RETURN_PATH);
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
          {connected && verified ? (
            <SellTicketForm initialEventId={initialEvent} />
          ) : connected ? (
            <div className="rounded-card border border-line bg-surface p-4.5 flex flex-col gap-3.5 text-sm">
              <p className="m-0 flex items-start gap-3 text-ink-2">
                <ShieldCheck className="size-5 shrink-0 text-accent" aria-hidden="true" />
                Para vender entradas tenés que verificar tu identidad. Es una sola vez y protege a quien te compra.
              </p>
              <Button size="full" onClick={openKycSheet}>
                Verificar mi identidad
              </Button>
            </div>
          ) : (
            <div className="rounded-card border border-line p-4.5 flex items-center gap-3.5 text-sm bg-transparent text-ink-3">
              <Ticket className="size-5 shrink-0" aria-hidden="true" />
              <p className="m-0">Primero conectá Mercado Pago.</p>
            </div>
          )}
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
