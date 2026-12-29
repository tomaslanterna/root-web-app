/** Texto para comparar: sin tildes, en minúscula y sin espacios de más. */
export function normalizeSearch(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
}

/** Si cada palabra buscada está en alguno de los campos: "techno monte" encuentra "Techno del Este" en Montevideo. */
export function matchesSearch(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const text = normalizeSearch(fields.filter(Boolean).join(" "));
  return normalizeSearch(query).split(" ").every((word) => text.includes(word));
}
