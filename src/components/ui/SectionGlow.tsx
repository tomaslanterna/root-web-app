import "./section-glow.css";
import { cn } from "@/lib/utils";

/**
 * Fondo celeste oscuro que se funde en negro, arriba de Comunidades y Crews. Es fijo: no cambia con el contenido, a
 * diferencia de `HeaderGlow`, que es solo de la home de eventos. Va una vez detrás de la página (`fixed`) y otra dentro
 * del encabezado opaco del celular: las dos arrancan en el borde de arriba, así que coinciden. Decorativo.
 */
export function SectionGlow({ className, fixed = false }: { className?: string; fixed?: boolean }) {
  return (
    <div
      aria-hidden="true"
      data-viewport-fixed={fixed ? "" : undefined}
      className={cn("section-glow", fixed ? "fixed inset-x-0 top-0 z-0 h-[300px] md:h-[420px]" : "absolute inset-0", className)}
    />
  );
}
