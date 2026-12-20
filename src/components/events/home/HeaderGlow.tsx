import "./home.css";
import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Reflejo difuminado del primer destacado, de 300px desde arriba de la pantalla: le da color al vidrio del header y de
 * los filtros. Se pone una vez detrás de la página y otra dentro de cada bloque opaco. Un bloque que no está pegado arriba
 * pone en su estilo `--glow-top` = lo que está corrido (en negativo), para que las partes coincidan. Decorativo; en escritorio no va (ahí está la barra de arriba).
 */
export function HeaderGlow({ src, className }: { src: string | null; className?: string }) {
  if (!src) return null;
  return (
    <div aria-hidden="true" className={cn("home-glow md:hidden", className)}>
      <div className="home-glow__layer">
        {/* Imagen chiquita: con 48px de blur no hace falta más resolución. */}
        <Image src={src} alt="" width={128} height={160} loading="eager" draggable={false} className="home-glow__image object-cover max-w-none" />
      </div>
    </div>
  );
}
