let locks = 0;
let previous = "";

/**
 * Deja quieta la página mientras hay una hoja abierta; devuelve la función que la suelta. Va en `html` y no en `body`:
 * globals.css le pone `overflow-x: clip` a `html`, y con eso el navegador ya no toma el overflow del `body` para la
 * ventana (el fondo se seguía moviendo en iPhone). Cuenta las hojas abiertas: cerrar la de arriba no suelta la de abajo.
 */
export function lockPageScroll(root: { style: { overflow: string } } = document.documentElement): () => void {
  if (locks === 0) {
    previous = root.style.overflow;
    root.style.overflow = "hidden";
  }
  locks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks -= 1;
    if (locks === 0) root.style.overflow = previous;
  };
}
