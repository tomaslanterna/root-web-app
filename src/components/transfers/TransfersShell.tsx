"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { RequireLogin } from "@/components/ui/RequireLogin";
import { TransfersGate } from "@/components/transfers/TransfersGate";
import { appReturnUrl, connectOutcomeMessage, isConnectReturn, parseConnectOutcome } from "@/lib/mercadoPagoConnect";
import { cn } from "@/lib/utils";

/**
 * Envoltorio de /transfers: sesión y permiso (por ahora, ADMIN). La única pantalla que se ve sin sesión es la vuelta
 * de Mercado Pago (`/transfers/sell?mp=…`): en la app esa vuelta cae en el navegador de adentro, que no tiene la
 * sesión de la app, y ahí solo hay que mandar a la persona de vuelta a root.
 */
export function TransfersShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { user, isLoading } = useAuth();
  const mp = params.get("mp");

  if (!isLoading && !user && isConnectReturn(pathname, mp)) {
    return <MercadoPagoReturnNotice outcome={parseConnectOutcome(mp)} />;
  }
  return (
    <RequireLogin>
      <TransfersGate>{children}</TransfersGate>
    </RequireLogin>
  );
}

function MercadoPagoReturnNotice({ outcome }: { outcome: ReturnType<typeof parseConnectOutcome> }) {
  const message = outcome ? connectOutcomeMessage(outcome) : null;
  const success = message?.tone === "success";
  const Icon = success ? CheckCircle2 : AlertTriangle;

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col items-center justify-center gap-5 px-6 text-center">
      <Icon className={cn("size-12", success ? "text-accent" : "text-danger")} aria-hidden="true" />
      <div className="flex flex-col gap-2 max-w-sm">
        <h1 className="font-display m-0 text-2xl">{message?.title ?? "Mercado Pago"}</h1>
        <p className="m-0 text-ink-2">{message?.body}</p>
        <p className="m-0 text-ink-2">Volvé a root para seguir.</p>
      </div>
      {/* El esquema root:// lo abre la app (iOS y Android); en una computadora no hace nada. */}
      <a
        href={appReturnUrl(outcome)}
        className="h-12 px-6 rounded-control bg-accent text-on-accent font-bold flex items-center justify-center"
      >
        Volver a root
      </a>
      <Link href="/settings/payments" className="text-sm text-ink-2 underline underline-offset-4">
        Seguir en la web
      </Link>
    </main>
  );
}
