export const LIMITE_PAGINA = 20;
const PREFIJO_CURSOR_OFFSET = "roomies-offset:";

export interface PaginaCursorDto {
  items: unknown[];
  siguienteCursor: string | null;
}

/** Valida la envoltura de página compartida por las listas del Gateway. */
export function parametrosCursor(cursor: string | null): Record<string, string> {
  if (cursor?.startsWith(PREFIJO_CURSOR_OFFSET)) {
    const offset = Number(cursor.slice(PREFIJO_CURSOR_OFFSET.length));
    return Number.isSafeInteger(offset) && offset >= 0 ? { offset: String(offset) } : {};
  }
  return cursor ? { cursor } : { offset: "0" };
}

export function leerPaginaCursor(datos: unknown, cursor: string | null = null): PaginaCursorDto | null {
  if (Array.isArray(datos)) {
    const esOffset = cursor === null || cursor.startsWith(PREFIJO_CURSOR_OFFSET);
    const offset = cursor?.startsWith(PREFIJO_CURSOR_OFFSET)
      ? Number(cursor.slice(PREFIJO_CURSOR_OFFSET.length))
      : 0;
    const siguienteCursor = esOffset && datos.length === LIMITE_PAGINA
      ? `${PREFIJO_CURSOR_OFFSET}${offset + datos.length}`
      : null;
    return { items: datos, siguienteCursor };
  }
  if (typeof datos !== "object" || datos === null) return null;
  const pagina = datos as Record<string, unknown>;
  if (!Array.isArray(pagina.items)) return null;
  const siguiente = pagina.siguiente_cursor;
  if (siguiente !== null && (typeof siguiente !== "string" || !siguiente.trim())) return null;
  return { items: pagina.items, siguienteCursor: siguiente as string | null };
}

/** Añade elementos por ID sin duplicarlos al cargar cursores repetidos. */
export function unirPorId<T>(actuales: readonly T[], nuevos: readonly T[], id: (item: T) => number): T[] {
  const porId = new Map<number, T>();
  for (const item of actuales) porId.set(id(item), item);
  for (const item of nuevos) porId.set(id(item), item);
  return Array.from(porId.values());
}
