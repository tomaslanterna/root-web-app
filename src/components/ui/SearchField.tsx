import type { Ref } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Lo que busca, para lectores de pantalla ("Buscar comunidades"). */
  label: string;
  placeholder: string;
  className?: string;
  inputRef?: Ref<HTMLInputElement>;
}

/**
 * Campo de búsqueda. En Comunidades y Explorar crews filtra lo que se ve ahí; en `/search` (que se abre con `SearchButton`, solo
 * en Eventos) busca en toda la app. Sólido, sin blur, porque scrollea con la lista.
 */
export function SearchField({ value, onChange, label, placeholder, className, inputRef }: SearchFieldProps) {
  return (
    <div
      role="search"
      className={cn(
        "flex h-11 shrink-0 items-center gap-2 rounded-full border border-white/10 bg-white/[0.07] pl-4 pr-1 text-ink-3 transition-colors focus-within:border-white/25 focus-within:text-ink-2",
        className,
      )}
    >
      <Search className="size-[17px] shrink-0" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // "Buscar" del teclado: ya está filtrado, solo se esconde el teclado para ver la lista.
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        enterKeyHint="search"
        autoComplete="off"
        className="h-full min-w-0 flex-1 border-0 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-3"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Borrar búsqueda"
          className="flex size-9 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
