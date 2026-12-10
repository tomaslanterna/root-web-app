import { missingFieldsMessage } from "@/lib/requiredFields";

/** Debajo de un botón deshabilitado: qué falta completar para poder seguir. */
export function MissingFieldsHint({ id, missing }: { id: string; missing: readonly string[] }) {
  return (
    <p id={id} aria-live="polite" className="m-0 mt-3 px-2 text-center text-xs leading-relaxed text-neutral-400 empty:hidden">
      {missingFieldsMessage(missing)}
    </p>
  );
}
