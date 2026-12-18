import type { ReactNode } from "react";
import { RequireLogin } from "@/components/ui/RequireLogin";
import { TransfersGate } from "@/components/transfers/TransfersGate";

/**
 * Sin sesión se ve "Iniciá sesión" en lugar de una pantalla que después falla al guardar. Con sesión, solo entra
 * quien puede usar la reventa (por ahora, ADMIN; ver src/lib/transfersAccess.ts).
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <RequireLogin>
      <TransfersGate>{children}</TransfersGate>
    </RequireLogin>
  );
}
