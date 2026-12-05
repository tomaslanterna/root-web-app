/** Margen para considerar que una hoja está "extendida" (a la altura máxima). */
const EXPANDED_MARGIN_PX = 40;

interface SettleInput {
  /** Altura al empezar a arrastrar. */
  startHeight: number;
  /** Cuánto subió el dedo (positivo = hacia arriba, negativo = hacia abajo). */
  deltaY: number;
  durationMs: number;
  /** Altura inicial de la hoja (la "comprimida"). */
  compactHeight: number;
  maxHeight: number;
  /** false = decisión obligatoria: el gesto nunca la cierra. */
  dismissible: boolean;
}

/**
 * Altura en la que queda una hoja al soltar el gesto; 0 = se cierra. Hay dos alturas: comprimida (la inicial) y
 * extendida (la máxima). Va a la más cercana, o a la siguiente en la dirección del gesto si fue rápido; por debajo de
 * la comprimida se cierra. Si la comprimida ya es casi la máxima (hojas que abren casi a pantalla completa), no hay
 * un paso intermedio: deslizar hacia abajo la cierra directamente.
 */
export function settleSheetHeight({ startHeight, deltaY, durationMs, compactHeight, maxHeight, dismissible }: SettleInput): number {
  const duration = Math.max(durationMs, 1);
  const closed = dismissible ? 0 : compactHeight;
  const hasTwoHeights = compactHeight < maxHeight - EXPANDED_MARGIN_PX;
  const expanded = hasTwoHeights && startHeight >= maxHeight - EXPANDED_MARGIN_PX;
  const fast = Math.abs(deltaY) > 40 && Math.abs(deltaY) / duration > 0.45;
  if (fast) {
    if (deltaY > 0) return maxHeight;
    return expanded ? compactHeight : closed;
  }
  const finalHeight = startHeight + deltaY;
  if (finalHeight < compactHeight * 0.75) return closed;
  return finalHeight > (compactHeight + maxHeight) / 2 ? maxHeight : compactHeight;
}
