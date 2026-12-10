/** Un campo obligatorio: texto (solo espacios cuenta como vacío) o una casilla / condición que tiene que ser true. */
export interface RequiredField {
  /** Cómo se nombra en "Te falta: …". */
  label: string;
  value: string | boolean | null | undefined;
}

/** Nombres de los campos obligatorios sin completar, en el orden del formulario. */
export function missingFields(fields: readonly RequiredField[]): string[] {
  return fields
    .filter(({ value }) => (typeof value === "string" ? value.trim() === "" : !value))
    .map(({ label }) => label);
}

/** "Te falta: email, alias y país." o "" si está todo. */
export function missingFieldsMessage(missing: readonly string[]): string {
  if (missing.length === 0) return "";
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} y ${missing[missing.length - 1]}`;
  return `Te falta: ${list}.`;
}
