"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { TRANSFERS_MODE } from "@/lib/features";
import { canUseTransfers } from "@/lib/transfersAccess";

/**
 * Las pantallas de /transfers solo para quien puede usarlas (por ahora, ADMIN). Al resto lo manda a /events, igual
 * que la redirección de cuando la función está apagada. Va dentro de RequireLogin: acá siempre hay sesión.
 */
export function TransfersGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { user } = useAuth();
  const allowed = canUseTransfers(user, TRANSFERS_MODE);

  useEffect(() => {
    if (!allowed) router.replace("/events");
  }, [allowed, router]);

  if (!allowed) return null;
  return <>{children}</>;
}
