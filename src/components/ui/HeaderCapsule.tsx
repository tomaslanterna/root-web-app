import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cada botón de la cápsula (área táctil de 44px). Tiene que ser hijo directo de `HeaderCapsule`. */
export const HEADER_ACTION =
  "relative flex h-[38px] w-[42px] shrink-0 items-center justify-center rounded-[19px] text-accent transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-accent before:absolute before:inset-x-0 before:-inset-y-[3px] before:content-['']";

export const HEADER_ACTION_ICON = "size-[19px]";

/**
 * Cápsula de vidrio de arriba a la derecha con las acciones de esa pantalla: Buscar y Mensajes solo en Eventos (Emil, 29/12), el radar
 * en Crews, foto, avisos y Configuración en Perfil. No se mueve cuando aparece la barra de vidrio del encabezado (HeaderGlass).
 * `clear`: vidrio casi transparente, para las pantallas con fondo petróleo; en Eventos es gris fijo.
 * El contenedor mide 44px para no cambiar el alto del encabezado.
 */
export function HeaderCapsule({ children, className, clear = false }: { children: ReactNode; className?: string; clear?: boolean }) {
  return (
    <div className={cn("flex h-11 shrink-0 items-center", className)}>
      <div className={cn("glass flex h-10 items-center rounded-[20px] px-[3px]", clear ? "glass--clear" : "glass--neutral")}>{children}</div>
    </div>
  );
}
