
export const LIMITE_PAGINA = 20;

export interface PaginaCursorDto {
  items: unknown[];
  siguienteCursor: string | null;
}

/** Valida la envoltura de página compartida por las listas del Gateway. */
export function parametrosCursor(cursor: string | null): Record<string, string> {
  // La primera página se solicita sin cursor. Las siguientes usan el valor opaco
  // que entrega el Gateway; esta API no admite paginación por offset.
  return cursor ? { cursor } : {};
}

export function leerPaginaCursor(
  datos: unknown,
  cursor: string | null = null
): PaginaCursorDto | null {
  if (Array.isArray(datos)) {
    // Una lista sin metadatos no entrega el cursor de la página siguiente.
    return { items: datos, siguienteCursor: null };
  }

  if (typeof datos !== "object" || datos === null) return null;

  const pagina = datos as Record<string, unknown>;

  if (!Array.isArray(pagina.items)) return null;

  const siguiente = pagina.siguiente_cursor;

  if (
    siguiente !== null &&
    (typeof siguiente !== "string" || !siguiente.trim())
  ) return null;

  return {
    items: pagina.items,
    siguienteCursor: siguiente as string | null,
  };
}

/** Añade elementos por ID sin duplicarlos al cargar cursores repetidos. */
export function unirPorId<T>(
  actuales: readonly T[],
  nuevos: readonly T[],
  id: (item: T) => number
): T[] {
  const porId = new Map<number, T>();

  for (const item of actuales) porId.set(id(item), item);
  for (const item of nuevos) porId.set(id(item), item);

  return Array.from(porId.values());
}
