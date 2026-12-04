import type { EnviarSolicitud, ResultadoServicio } from "@/services/conversacionesService";
import { solicitarJson } from "@/services/httpClient";
import type { TareaAsignarDto, TareaCrearDto, TareaEstadoDto } from "@/types/api/TareasDto";
import {
  LARGO_DESCRIPCION_TAREA_MAXIMO,
  LARGO_TITULO_TAREA_MAXIMO,
  LIMITE_PAGINA_TAREAS_MAXIMO,
  LIMITE_PAGINA_TAREAS_MINIMO,
  LIMITE_TAREAS_POR_PAGINA,
} from "@/types/api/TareasDto";
import type { ErrorHttp } from "@/types/Http";
import type { EstadoTarea, FiltroTareas, TareaArriendo } from "@/types/Tarea";
import { leerFecha } from "@/utils/chatFechas";
import { normalizarDescripcionTarea, normalizarTituloTarea } from "@/utils/tareasTexto";

// M4S3-D03 - servicio de tareas del arriendo (Contrato v2, cap. 6.3 + decision D04).
//
//   GET   /api/arriendos/{id}/tareas?estado=&limite=&cursor=   -> {items, siguiente_cursor}
//   POST  /api/arriendos/{id}/tareas  {titulo, descripcion?, id_asignado?}  -> Tarea (201)
//   PATCH /api/tareas/{id}            {id_asignado}   (asigna o reasigna; nada mas)
//   PATCH /api/tareas/{id}/estado     {estado: "Completada"}  (solo el asignado activo)
//
// No hay borrado, fecha limite ni reapertura. Nada de esto se valida "a medias": una respuesta
// que no cumple la forma esperada es `respuesta_invalida`, nunca una tarea inventada.

export interface PaginaTareas {
  /** En el orden en que las entrega la API; la pantalla las ordena para mostrarlas. */
  tareas: TareaArriendo[];
  /** Valor de `cursor` para la pagina siguiente; null si ya no hay mas. */
  siguienteCursor: string | null;
  /** id_usuario de quien consulta, que el backend desplegado (E06) devuelve en cada pagina; null si no llega. */
  idUsuarioActual: number | null;
}

export interface OpcionesListarTareas {
  filtro?: FiltroTareas;
  cursor?: string | null;
  limite?: number;
}

export const rutaTareasArriendo = (idArriendo: number): string => `/api/arriendos/${idArriendo}/tareas`;
export const rutaTarea = (idTarea: number): string => `/api/tareas/${idTarea}`;
export const rutaEstadoTarea = (idTarea: number): string => `${rutaTarea(idTarea)}/estado`;

function respuestaInvalida(estadoHttp: number): ErrorHttp {
  return {
    exito: false,
    codigo: "respuesta_invalida",
    error: "El servicio respondió algo que no pudimos interpretar.",
    estadoHttp,
  };
}

function peticionInvalida(error: string): ErrorHttp {
  return { exito: false, codigo: "peticion_invalida", error };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function esEnteroPositivo(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 1;
}

function esEstado(valor: unknown): valor is EstadoTarea {
  return valor === "Pendiente" || valor === "Completada";
}

/** Los ids de la API son enteros positivos; aqui entran como numero y salen como numero. */
export function esIdValido(valor: unknown): valor is number {
  return esEnteroPositivo(valor);
}

// ---------------------------------------------------------------------------
// Adaptador (DTO de la API -> modelo de la app)
// ---------------------------------------------------------------------------

/**
 * Convierte una tarea de la API. `idArriendo` es el arriendo que se consulto: una tarea de otro
 * arriendo no se mezcla. id_creador y fecha_creacion son opcionales para el movil (no se usan
 * para decidir permisos), pero si llegan con un tipo incorrecto la respuesta se rechaza.
 */
export function leerTarea(fila: unknown, idArriendo: number): TareaArriendo | null {
  if (!esObjeto(fila)) return null;
  if (!esEnteroPositivo(fila.id_tarea)) return null;
  if (fila.id_arriendo !== idArriendo) return null;
  if (typeof fila.titulo !== "string") return null;
  const titulo = fila.titulo.trim();
  if (titulo.length < 1 || titulo.length > LARGO_TITULO_TAREA_MAXIMO) return null;
  if (!esEstado(fila.estado)) return null;

  let descripcion: string | null = null;
  if (fila.descripcion !== undefined && fila.descripcion !== null) {
    if (typeof fila.descripcion !== "string" || fila.descripcion.length > LARGO_DESCRIPCION_TAREA_MAXIMO) return null;
    descripcion = fila.descripcion.trim() || null;
  }

  let idAsignado: number | null = null;
  if (fila.id_asignado !== undefined && fila.id_asignado !== null) {
    if (!esEnteroPositivo(fila.id_asignado)) return null;
    idAsignado = fila.id_asignado;
  }

  let idCreador: number | null = null;
  if (fila.id_creador !== undefined && fila.id_creador !== null) {
    if (!esEnteroPositivo(fila.id_creador)) return null;
    idCreador = fila.id_creador;
  }

  let fechaCreacion: string | null = null;
  if (fila.fecha_creacion !== undefined && fila.fecha_creacion !== null) {
    if (typeof fila.fecha_creacion !== "string" || !leerFecha(fila.fecha_creacion)) return null;
    fechaCreacion = fila.fecha_creacion;
  }

  return {
    idTarea: fila.id_tarea,
    idArriendo,
    titulo,
    descripcion,
    idAsignado,
    estado: fila.estado,
    idCreador,
    fechaCreacion,
  };
}

function leerPaginaTareas(datos: unknown, idArriendo: number): PaginaTareas | null {
  if (!esObjeto(datos) || !Array.isArray(datos.items)) return null;
  if (!("siguiente_cursor" in datos)) return null;
  const cursor = datos.siguiente_cursor;
  if (cursor !== null && (typeof cursor !== "string" || !cursor.trim())) return null;

  const crudo = datos.id_usuario_actual;
  if (crudo !== undefined && crudo !== null && !esEnteroPositivo(crudo)) return null;

  const tareas: TareaArriendo[] = [];
  const idsVistos = new Set<number>();
  for (const fila of datos.items) {
    const tarea = leerTarea(fila, idArriendo);
    if (!tarea) return null;
    // Una pagina no debe repetir tareas; si lo hace, se conserva la primera.
    if (idsVistos.has(tarea.idTarea)) continue;
    idsVistos.add(tarea.idTarea);
    tareas.push(tarea);
  }
  return { tareas, siguienteCursor: cursor, idUsuarioActual: (crudo as number | null | undefined) ?? null };
}

// ---------------------------------------------------------------------------
// Operaciones
// ---------------------------------------------------------------------------

/** GET /api/arriendos/{id}/tareas. 403 = ya no eres integrante activo (tampoco se lee por id). */
export async function listarTareas(
  idArriendo: number,
  opciones: OpcionesListarTareas = {},
  enviar: EnviarSolicitud = solicitarJson,
): Promise<ResultadoServicio<PaginaTareas>> {
  if (!esEnteroPositivo(idArriendo)) return peticionInvalida("No pudimos identificar el arriendo.");

  const limite = opciones.limite ?? LIMITE_TAREAS_POR_PAGINA;
  if (!Number.isInteger(limite) || limite < LIMITE_PAGINA_TAREAS_MINIMO || limite > LIMITE_PAGINA_TAREAS_MAXIMO) {
    return peticionInvalida("El tamaño de página no es válido.");
  }
  const filtro = opciones.filtro ?? "Todas";
  if (filtro !== "Todas" && !esEstado(filtro)) return peticionInvalida("El filtro de tareas no es válido.");
  const cursor = opciones.cursor ?? null;
  if (cursor !== null && (typeof cursor !== "string" || !cursor.trim())) {
    return peticionInvalida("El cursor de la página no es válido.");
  }

  const partes = [`limite=${limite}`];
  if (filtro !== "Todas") partes.push(`estado=${filtro}`);
  if (cursor !== null) partes.push(`cursor=${encodeURIComponent(cursor)}`);

  const resultado = await enviar(`${rutaTareasArriendo(idArriendo)}?${partes.join("&")}`);
  if (!resultado.exito) return resultado;

  const pagina = leerPaginaTareas(resultado.datos, idArriendo);
  if (!pagina) return respuestaInvalida(resultado.estadoHttp);
  return { exito: true, datos: pagina, estadoHttp: resultado.estadoHttp };
}

/** La tarea que devuelve un POST/PATCH: 200 o 201 con una tarea del arriendo pedido. */
function leerTareaRespuesta(
  resultado: { datos: unknown; estadoHttp: number },
  idArriendo: number,
): ResultadoServicio<TareaArriendo> {
  const tarea = resultado.estadoHttp === 200 || resultado.estadoHttp === 201
    ? leerTarea(resultado.datos, idArriendo)
    : null;
  if (!tarea) return respuestaInvalida(resultado.estadoHttp);
  return { exito: true, datos: tarea, estadoHttp: resultado.estadoHttp };
}

/**
 * POST /api/arriendos/{id}/tareas. Cualquier integrante activo crea; nace Pendiente; el asignado,
 * si se envia, debe ser integrante activo (la API responde 422 si no).
 * El contrato permite Idempotency-Key en los POST, pero el cliente HTTP actual no envia
 * cabeceras propias: la pantalla impide el doble envio mientras la peticion esta en curso.
 */
export async function crearTarea(
  idArriendo: number,
  datos: { titulo: string; descripcion?: string | null; idAsignado?: number | null },
  enviar: EnviarSolicitud = solicitarJson,
): Promise<ResultadoServicio<TareaArriendo>> {
  if (!esEnteroPositivo(idArriendo)) return peticionInvalida("No pudimos identificar el arriendo.");
  const titulo = normalizarTituloTarea(datos.titulo);
  if (titulo === null) {
    return peticionInvalida(`El título debe tener entre 1 y ${LARGO_TITULO_TAREA_MAXIMO} caracteres.`);
  }
  const descripcion = normalizarDescripcionTarea(datos.descripcion);
  if (descripcion === null) {
    return peticionInvalida(`La descripción no puede superar ${LARGO_DESCRIPCION_TAREA_MAXIMO} caracteres.`);
  }
  const idAsignado = datos.idAsignado ?? undefined;
  if (idAsignado !== undefined && !esEnteroPositivo(idAsignado)) {
    return peticionInvalida("No pudimos identificar a quién se la asignas.");
  }

  const cuerpo: TareaCrearDto = {
    titulo,
    ...(descripcion === undefined ? {} : { descripcion }),
    ...(idAsignado === undefined ? {} : { id_asignado: idAsignado }),
  };
  const resultado = await enviar(rutaTareasArriendo(idArriendo), { metodo: "POST", cuerpo });
  if (!resultado.exito) return resultado;
  return leerTareaRespuesta(resultado, idArriendo);
}

/**
 * PATCH /api/tareas/{id} con { id_asignado }: asigna o reasigna una tarea (incluida la que quedo
 * sin asignar tras un retiro). El contrato no define "des-asignar": solo se envia un integrante.
 */
export async function asignarTarea(
  idArriendo: number,
  idTarea: number,
  idAsignado: number,
  enviar: EnviarSolicitud = solicitarJson,
): Promise<ResultadoServicio<TareaArriendo>> {
  if (!esEnteroPositivo(idArriendo) || !esEnteroPositivo(idTarea)) {
    return peticionInvalida("No pudimos identificar la tarea.");
  }
  if (!esEnteroPositivo(idAsignado)) return peticionInvalida("No pudimos identificar a quién se la asignas.");

  const cuerpo: TareaAsignarDto = { id_asignado: idAsignado };
  const resultado = await enviar(rutaTarea(idTarea), { metodo: "PATCH", cuerpo });
  if (!resultado.exito) return resultado;
  return leerTareaRespuesta(resultado, idArriendo);
}

/**
 * PATCH /api/tareas/{id}/estado con { estado: "Completada" }. Solo el asignado activo puede
 * (cualquier otro integrante, incluido el responsable, recibe 403). No se reabre una tarea.
 */
export async function completarTarea(
  idArriendo: number,
  idTarea: number,
  enviar: EnviarSolicitud = solicitarJson,
): Promise<ResultadoServicio<TareaArriendo>> {
  if (!esEnteroPositivo(idArriendo) || !esEnteroPositivo(idTarea)) {
    return peticionInvalida("No pudimos identificar la tarea.");
  }
  const cuerpo: TareaEstadoDto = { estado: "Completada" };
  const resultado = await enviar(rutaEstadoTarea(idTarea), { metodo: "PATCH", cuerpo });
  if (!resultado.exito) return resultado;

  const lectura = leerTareaRespuesta(resultado, idArriendo);
  // La respuesta debe confirmar lo pedido: una tarea que sigue Pendiente no es un exito.
  if (lectura.exito && (lectura.datos.idTarea !== idTarea || lectura.datos.estado !== "Completada")) {
    return respuestaInvalida(resultado.estadoHttp);
  }
  return lectura;
}

/**
 * Servicios de tareas atados a una identidad (igual que el chat y Mi arriendo): si la cuenta cambia
 * mientras una respuesta esta en vuelo, no se envia el token de otra cuenta.
 */
export function crearServiciosTareas(identidadEsperada: string, solicitar: EnviarSolicitud = solicitarJson) {
  const enviar: EnviarSolicitud = (ruta, opciones) => solicitar(ruta, { ...opciones, identidadEsperada });
  return {
    listarTareas: (idArriendo: number, opciones?: OpcionesListarTareas) => listarTareas(idArriendo, opciones, enviar),
    crearTarea: (idArriendo: number, datos: { titulo: string; descripcion?: string | null; idAsignado?: number | null }) =>
      crearTarea(idArriendo, datos, enviar),
    asignarTarea: (idArriendo: number, idTarea: number, idAsignado: number) =>
      asignarTarea(idArriendo, idTarea, idAsignado, enviar),
    completarTarea: (idArriendo: number, idTarea: number) => completarTarea(idArriendo, idTarea, enviar),
  };
}

export type ServiciosTareas = ReturnType<typeof crearServiciosTareas>;
