/**
 * Reglas del alias (nombre de usuario público, va en la URL del perfil). Las mismas que el backend
 * (domain.ValidUsername): 3 a 30 caracteres a-z, 0-9, punto o guion bajo, sin punto al principio ni al final.
 * Los reservados ("admin", "root"…) los informa `check-username`.
 */
export const ALIAS_MIN = 3;
export const ALIAS_MAX = 30;

// Espacios de cualquier tipo (Unicode incluido), saltos, tabs y caracteres invisibles (ancho cero, controles).
const BLANKS = /[\s\p{Z}\p{Cc}\p{Cf}ᅟᅠ⠀ㅤﾠ]/gu;

/** Saca todos los espacios y pasa a minúsculas, que es como lo guarda el backend. */
export function cleanAlias(raw: string): string {
  return raw.replace(BLANKS, "").toLowerCase();
}

/**
 * Valor del campo después de escribir, pegar o autocompletar. Además de limpiar los espacios, ignora el doble espacio
 * de iOS/Android, que el teclado convierte en ". ": sin esto quedaba un punto que nadie escribió.
 */
export function nextAlias(previous: string, raw: string): string {
  const next = cleanAlias(raw);
  if (next !== previous && cleanAlias(raw.replace(/\.\s+/gu, "")) === previous) return previous;
  return next;
}

/** Qué tiene mal el alias, o "" si cumple el formato. */
export function aliasError(alias: string): string {
  if (!cleanAlias(alias)) return "Ingresá tu alias.";
  if (cleanAlias(alias).length !== alias.length) return "El alias no puede tener espacios.";
  if (!/^[a-z0-9._]+$/.test(alias)) return "Usá solo letras minúsculas sin acento, números, punto o guion bajo.";
  if (alias.length < ALIAS_MIN) return `El alias tiene que tener al menos ${ALIAS_MIN} caracteres.`;
  if (alias.length > ALIAS_MAX) return `El alias puede tener como máximo ${ALIAS_MAX} caracteres.`;
  if (alias.startsWith(".") || alias.endsWith(".")) return "El alias no puede empezar ni terminar con punto.";
  return "";
}
