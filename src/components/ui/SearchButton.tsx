import Link from "next/link";
import { Search } from "lucide-react";
import { HEADER_ACTION, HEADER_ACTION_ICON } from "./HeaderCapsule";

/** Acceso a la búsqueda global (eventos, personas y comunidades), solo en Eventos; las demás pantallas usan `SearchField`. Va dentro de `HeaderCapsule`. */
export function SearchButton() {
  return (
    <Link href="/search" aria-label="Buscar" onClick={(event) => event.stopPropagation()} className={HEADER_ACTION}>
      <Search className={HEADER_ACTION_ICON} aria-hidden="true" />
    </Link>
  );
}
