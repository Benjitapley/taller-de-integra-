import { LARGO_DESCRIPCION_TAREA_MAXIMO, LARGO_TITULO_TAREA_MAXIMO } from "@/types/api/TareasDto";

// M4S3-D03 - validacion de los textos de una tarea (Contrato v2 6.3): sin dependencias de red ni de React.

/**
 * Titulo de una tarea nueva: se recortan los bordes y debe tener 1-120 caracteres.
 * Devuelve null si no es valido (el formulario muestra el mensaje).
 */
export function normalizarTituloTarea(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const limpio = texto.trim();
  return limpio.length >= 1 && limpio.length <= LARGO_TITULO_TAREA_MAXIMO ? limpio : null;
}

/**
 * Descripcion opcional (<= 1000). "" o solo espacios = sin descripcion (undefined).
 * null = la descripcion supera el maximo o no es texto.
 */
export function normalizarDescripcionTarea(texto: unknown): string | undefined | null {
  if (texto === undefined || texto === null) return undefined;
  if (typeof texto !== "string") return null;
  const limpio = texto.trim();
  if (limpio === "") return undefined;
  return limpio.length <= LARGO_DESCRIPCION_TAREA_MAXIMO ? limpio : null;
}
