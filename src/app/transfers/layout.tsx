import { Suspense, type ReactNode } from "react";
import { TransfersShell } from "@/components/transfers/TransfersShell";

/**
 * Sin sesión se ve "Iniciá sesión" en lugar de una pantalla que después falla al guardar. Con sesión, solo entra
 * quien puede usar la reventa (por ahora, ADMIN; ver src/lib/transfersAccess.ts). La excepción es la vuelta de
 * Mercado Pago sin sesión (ver TransfersShell). Lee la URL: va en Suspense por cacheComponents.
 */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <TransfersShell>{children}</TransfersShell>
    </Suspense>
  );
}
