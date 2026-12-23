/**
 * Lo último que mostró cada pantalla de la barra, en memoria (Mathi, 23/12: "algunas se recargan cuando terminas de
 * scrollear"). Next guarda vivas solo 3 pantallas, así que con 4 o 5 pestañas siempre hay alguna que se arma de nuevo al
 * llegar: con esto arranca con sus datos, su pestaña interna y sus filtros, y se actualiza por detrás sin esqueleto.
 *
 * Las claves de datos de una cuenta llevan su id: al cambiar de cuenta no se ve lo de la anterior.
 */
const MAX_ENTRIES = 60;
const entries = new Map<string, unknown>();
const pending = new Map<string, Promise<unknown>>();

export function readScreenData<T>(key: string): T | undefined {
  return entries.get(key) as T | undefined;
}

export function writeScreenData<T>(key: string, value: T): void {
  entries.delete(key);
  entries.set(key, value);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value as string);
}

/**
 * Pide y guarda. Si ya hay un pedido igual en camino se suma a ese: al deslizar, la vista previa y la pantalla real de
 * la misma pestaña arrancan casi juntas y así reciben lo mismo en el mismo momento, con un solo pedido al backend.
 * `force`: después de un cambio (crear, sumarse), donde lo que está en camino ya es viejo.
 */
export function loadScreenData<T>(key: string, fetcher: () => Promise<T>, force = false): Promise<T> {
  const current = pending.get(key) as Promise<T> | undefined;
  if (current && !force) return current;
  const request: Promise<T> = fetcher().then(
    (value) => {
      // Si mientras tanto se forzó otro, manda el más nuevo.
      if (pending.get(key) === request) {
        pending.delete(key);
        writeScreenData(key, value);
      }
      return value;
    },
    (error: unknown) => {
      if (pending.get(key) === request) pending.delete(key);
      throw error;
    },
  );
  pending.set(key, request);
  return request;
}
