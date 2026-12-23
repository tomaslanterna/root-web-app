/**
 * Deslizar una fila hacia la izquierda para hacer algo, con el gesto de sumar una canción a la cola en Spotify (Mathi, 23/12,
 * del otro lado): la fila sigue al dedo y descubre la acción a la derecha; pasado el punto se "arma" y, al soltar, vuelve sola y la hace.
 * Acá están las cuentas; el DOM lo mueve `SwipeActionRow`.
 */

/** Ancho de la acción que queda a la vista (pt). */
export const ACTION_WIDTH = 116;
/** Recorrido de la fila desde el que soltar hace la acción (pt). */
export const ARM_AT = 92;
/** Después de mostrar toda la acción, la fila acompaña al dedo cada vez menos. */
const RESISTANCE = 0.3;

/** Cuánto se corre la fila cuando el dedo recorrió `drag` pt hacia la izquierda (sin signo). */
export function rowOffset(drag: number): number {
  if (drag <= 0) return 0;
  return drag <= ACTION_WIDTH ? drag : ACTION_WIDTH + (drag - ACTION_WIDTH) * RESISTANCE;
}

/** Cuánto se ve el texto de la acción: primero solo el ícono, y entero un poco antes de armarse. */
export const labelOpacity = (offset: number) => Math.min(1, Math.max(0, (offset - 50) / 34));

export const isArmed = (offset: number) => offset >= ARM_AT;
