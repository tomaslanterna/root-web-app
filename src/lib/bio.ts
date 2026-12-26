/** Mismo límite que el backend (`domain.MaxBioLength`): si cambia uno, cambiar el otro. */
export const BIO_MAX = 150;
const MAX_LINES = 5;

/** Largo como lo cuenta el backend: por carácter Unicode, no por unidad UTF-16 (un emoji simple es 1). */
export const bioLength = (bio: string): number => [...bio].length;

/** Cómo queda guardada: sin espacios de más ni renglones vacíos, hasta 5 renglones (`domain.NormalizeBio`). */
export function normalizeBio(raw: string): string {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return [...lines.slice(0, MAX_LINES - 1), lines.slice(MAX_LINES - 1).join(" ")].filter(Boolean).join("\n");
}
