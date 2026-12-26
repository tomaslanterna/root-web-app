import "./section-glow.css";
import { cn } from "@/lib/utils";

/**
 * Fondo de todas las pantallas principales: negro con el resplandor petróleo arriba. `fixed`: detrás de la página entera;
 * va primero y es opaco, así que el contenido necesita `relative` para quedar encima. Sin `fixed`: la parte que le toca a
 * un bloque opaco (el fijo de la home), que pone en su estilo `--glow-top` si no arranca arriba de todo. Decorativo.
 */
export function SectionGlow({ className, fixed = false }: { className?: string; fixed?: boolean }) {
  return <div aria-hidden="true" className={cn("section-glow", fixed ? "section-glow--page" : "absolute inset-0", className)} />;
}
