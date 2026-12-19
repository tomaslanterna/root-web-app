"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { RequireLogin } from "@/components/ui/RequireLogin";
import { TransfersGate } from "@/components/transfers/TransfersGate";
import { appReturnUrl, connectOutcomeMessage, isConnectReturn, parseConnectOutcome } from "@/lib/mercadoPagoConnect";
import { appTransferUrl, checkoutReturnMessage, isCheckoutReturn, parseCheckoutReturn, transferIdFromPath } from "@/lib/transferBuy";
import { cn } from "@/lib/utils";

/**
 * Envoltorio de /transfers: sesión y permiso (por ahora, ADMIN). Lo único que se ve sin sesión son las vueltas de
 * Mercado Pago: la de conectar la cuenta (`/transfers/sell?mp=…`) y la del checkout (`/transfers/{id}?status=…`). En
 * la app caen en el navegador de adentro, que no tiene la sesión de la app, y ahí solo hay que volver a root.
 */
export function TransfersShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { user, isLoading } = useAuth();
  const mp = params.get("mp");
  const status = params.get("status");

  if (!isLoading && !user && isConnectReturn(pathname, mp)) {
    return <MercadoPagoReturnNotice outcome={parseConnectOutcome(mp)} />;
  }
  if (!isLoading && !user && isCheckoutReturn(pathname, status)) {
    const checkoutReturn = parseCheckoutReturn(status);
    const message = checkoutReturnMessage(checkoutReturn);
    return (
      <ReturnNotice
        success={message.tone === "success"}
        title={message.title}
        body={message.body}
        appUrl={appTransferUrl(transferIdFromPath(pathname) ?? "", checkoutReturn)}
        webHref={pathname}
      />
    );
  }
  return (
    <RequireLogin>
      <TransfersGate>{children}</TransfersGate>
    </RequireLogin>
  );
}

function MercadoPagoReturnNotice({ outcome }: { outcome: ReturnType<typeof parseConnectOutcome> }) {
  const message = outcome ? connectOutcomeMessage(outcome) : null;
  return (
    <ReturnNotice
      success={message?.tone === "success"}
      title={message?.title ?? "Mercado Pago"}
      body={message?.body ?? ""}
      appUrl={appReturnUrl(outcome)}
      webHref="/settings/payments"
    />
  );
}

interface ReturnNoticeProps {
  success: boolean;
  title: string;
  body: string;
  /** `root://…`: lo abre la app (iOS y Android); en una computadora no hace nada. */
  appUrl: string;
  /** Para seguir en la web (pide iniciar sesión). */
  webHref: string;
}

function ReturnNotice({ success, title, body, appUrl, webHref }: ReturnNoticeProps) {
  const Icon = success ? CheckCircle2 : AlertTriangle;
  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col items-center justify-center gap-5 px-6 text-center">
      <Icon className={cn("size-12", success ? "text-accent" : "text-danger")} aria-hidden="true" />
      <div className="flex flex-col gap-2 max-w-sm">
        <h1 className="font-display m-0 text-2xl">{title}</h1>
        {body && <p className="m-0 text-ink-2">{body}</p>}
        <p className="m-0 text-ink-2">Volvé a root para seguir.</p>
      </div>
      <a href={appUrl} className="h-12 px-6 rounded-control bg-accent text-on-accent font-bold flex items-center justify-center">
        Volver a root
      </a>
      <Link href={webHref} className="text-sm text-ink-2 underline underline-offset-4">
        Seguir en la web
      </Link>
    </main>
  );
}
