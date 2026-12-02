import Link from "next/link";
import { SearchX } from "lucide-react";

/** Rutas que no existen (links viejos o mal copiados): en español y con salida, no el 404 en inglés de Next. */
export default function NotFound() {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-bg p-6 pb-28 text-center text-ink">
      <span className="size-14 rounded-full bg-surface-2 flex items-center justify-center">
        <SearchX className="size-6 text-ink-2" aria-hidden="true" />
      </span>
      <p className="m-0 text-lg font-semibold">Esta página no existe</p>
      <p className="m-0 max-w-xs text-sm text-ink-2">Puede que el link esté mal copiado o que ya no esté disponible.</p>
      <Link href="/events" className="h-11 px-5 rounded-control bg-accent text-on-accent text-sm font-semibold inline-flex items-center justify-center">
        Ir a eventos
      </Link>
    </div>
  );
}
