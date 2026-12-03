import { Lock } from "lucide-react";
import Link from "next/link";

/** Pantalla para quien entra sin sesión a algo que la necesita: explica y lleva directo a iniciar sesión. */
export function LoginRequired() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[100dvh] bg-bg text-center p-6 pb-28 text-ink">
      <div className="size-16 rounded-full bg-accent/10 flex items-center justify-center mb-5 border border-accent/20">
        <Lock className="size-7 text-accent" aria-hidden="true" />
      </div>
      <h2 className="font-display text-2xl uppercase tracking-tight mb-2">Iniciá sesión</h2>
      <p className="text-ink-2 text-sm max-w-xs mb-7 leading-relaxed">
        Para usar esta parte de root necesitás una cuenta. Entrá o creá una en un minuto.
      </p>
      <div className="flex flex-col gap-2 w-full max-w-xs">
        <Link
          href="/login"
          className="h-12 rounded-full bg-accent text-on-accent font-bold text-sm inline-flex items-center justify-center hover:brightness-95 transition active:scale-[0.98]"
        >
          Iniciar sesión
        </Link>
        <Link href="/register" className="h-11 rounded-full text-sm font-semibold text-ink-2 inline-flex items-center justify-center hover:text-ink">
          Crear cuenta
        </Link>
      </div>
    </div>
  );
}
