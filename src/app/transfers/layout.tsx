import type { ReactNode } from "react";
import { RequireLogin } from "@/components/ui/RequireLogin";

/** Sin sesión se ve "Iniciá sesión" en lugar de una pantalla que después falla al guardar. */
export default function Layout({ children }: { children: ReactNode }) {
  return <RequireLogin>{children}</RequireLogin>;
}
