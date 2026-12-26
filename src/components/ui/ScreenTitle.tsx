import "./screen-header.css";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Título de cada pestaña ("Comunidades", "Crews", "Transfers", "Perfil"), con el mismo tamaño y la misma tipografía en
 * todas. El logo de root va solo en Eventos. En el celular ocupa los 44px de los botones del encabezado, así queda a la
 * misma altura al pasar de una pestaña a otra. El tamaño sale del ancho de la pantalla para que "Comunidades", el más
 * largo, entre al lado de la cápsula: si se agranda, se corta.
 * Con `HeaderGlass` en el encabezado, al scrollear pasa al título chico de la barra de vidrio.
 */
export function ScreenTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1 className={cn("relative m-0 flex h-11 min-w-0 items-center font-display text-[min(28px,calc(10.2vw-14.5px))] leading-none md:text-[30px] lg:text-[44px]", className)}>
      <span className="header-title-big">{children}</span>
      <span aria-hidden="true" className="header-title-small absolute inset-y-0 left-0 flex items-center text-[17px]">
        {children}
      </span>
    </h1>
  );
}
