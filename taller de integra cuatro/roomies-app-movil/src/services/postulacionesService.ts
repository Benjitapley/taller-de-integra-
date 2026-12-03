import { solicitarJson } from "@/services/httpClient";
import { leerPaginaCursor } from "@/utils/paginacionCursor";
import type { ErrorHttp } from "@/types/Http";
import type {
  EstadoPostulacion,
  PaginaPostulaciones,
  PaginaPostulantes,
  Postulacion,
  Postulante,
} from "@/types/Postulacion";

export type EstadoPostulacionDto = EstadoPostulacion;

export const ESTADOS_POSTULACION: readonly EstadoPostulacionDto[] = [
  "Pendiente",
  "Preseleccionada",
  "Aceptada",
  "Rechazada",
  "Cancelada",
];

/** Estados desde los que el postulante todavía puede retirar (contrato 4.2). */
export const ESTADOS_RETIRABLES: readonly EstadoPostulacionDto[] = ["Pendiente", "Preseleccionada"];

export const puedeRetirarse = (estado: EstadoPostulacion): boolean =>
  ESTADOS_RETIRABLES.includes(estado);

/** Lo que se usa de `solicitarJson`. Las pruebas pueden pasar una versión simulada. */
export type EnviarPostulacion = typeof solicitarJson;

function esEnteroPositivo(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 1;
}

const respuestaInvalida = (estadoHttp: number): ErrorHttp => ({
  exito: false,
  codigo: "respuesta_invalida",
  error: "El servicio respondió algo que no pudimos interpretar.",
  estadoHttp,
});

// Un fallo "ambiguo" no dice si la operación se aplicó: la petición pudo llegar al
// servidor aunque la respuesta no volviera. Antes de repetirla se consulta el estado.
export function esResultadoAmbiguo(error: ErrorHttp): boolean {
  if (error.codigo === "red" || error.codigo === "tiempo_agotado") return true;
  return error.codigo === "respuesta_invalida" && (error.estadoHttp ?? 0) < 300;
}

// ---------------------------------------------------------------------------
// Lectura de una postulación (la misma forma en la lista y en el detalle)
// ---------------------------------------------------------------------------

// Convierte una fila del backend (snake_case) al modelo de la app. Devuelve null
// si falta algo esencial o el estado no es uno de los conocidos: nunca se
// inventa un estado, porque un estado equivocado se vería como una decisión.
export function leerPostulacion(fila: unknown): Postulacion | null {
  if (typeof fila !== "object" || fila === null) return null;
  const f = fila as Record<string, unknown>;

  if (
    !esEnteroPositivo(f.id_postulacion) ||
    !esEnteroPositivo(f.id_publicacion) ||
    !esEnteroPositivo(f.id_usuario)
  ) {
    return null;
  }
  if (
    typeof f.estado !== "string" ||
    !ESTADOS_POSTULACION.includes(f.estado as EstadoPostulacionDto)
  ) {
    return null;
  }
  if (typeof f.fecha_postulacion !== "string") return null;

  const estado = f.estado as EstadoPostulacion;
  const motivo = [f.motivo_rechazo, f.motivoRechazo, f.motivo_decision, f.motivoDecision, f.motivo]
    .find((valor): valor is string => typeof valor === "string" && valor.trim().length > 0);
  return {
    idPostulacion: f.id_postulacion,
    idPublicacion: f.id_publicacion,
    idUsuario: f.id_usuario,
    estado,
    fechaPostulacion: f.fecha_postulacion,
    ...(typeof (f.fecha_estado ?? f.actualizada_en) === "string"
      ? { fechaEstado: (f.fecha_estado ?? f.actualizada_en) as string }
      : {}),
    ...(typeof f.titulo === "string" && f.titulo.trim() ? { tituloPublicacion: f.titulo } : {}),
    ...(typeof f.estado_publicacion === "string" && f.estado_publicacion
      ? { estadoPublicacion: f.estado_publicacion }
      : {}),
    ...(motivo ? { motivo: motivo.trim() } : {}),
    // id_arriendo solo tiene sentido con la postulación Aceptada (contrato 4.2).
    ...(estado === "Aceptada" && esEnteroPositivo(f.id_arriendo) ? { idArriendo: f.id_arriendo } : {}),
  };
}

// ---------------------------------------------------------------------------
// Postular (M4-C10)
// ---------------------------------------------------------------------------

/** Lo que devuelve el backend al crear una postulación (campos usados). */
export interface PostulacionCreadaResponse {
  id_postulacion: number;
  id_publicacion: number;
  estado: EstadoPostulacionDto;
  fecha_postulacion?: string;
}

export type ResultadoPostulacion =
  | { exito: true; datos: PostulacionCreadaResponse; estadoHttp: number }
  | ErrorHttp;

/** `motivo_postulante`: opcional, hasta 1000 caracteres (el servidor lo recorta). */
export const MAX_LARGO_MOTIVO_POSTULACION = 1000;

export const rutaPostular = (idPublicacion: number): string =>
  `/api/publicaciones/${idPublicacion}/postulaciones`;

// `datos` llega como unknown: JSON válido no es una respuesta válida.
function leerPostulacionCreada(datos: unknown): PostulacionCreadaResponse | null {
  if (typeof datos !== "object" || datos === null) return null;
  const { id_postulacion, id_publicacion, estado, fecha_postulacion } =
    datos as Record<string, unknown>;

  if (!esEnteroPositivo(id_postulacion) || !esEnteroPositivo(id_publicacion)) return null;
  // El contrato (4.2) responde 201 con la postulación en Pendiente.
  if (estado !== "Pendiente") return null;

  return {
    id_postulacion,
    id_publicacion,
    estado,
    ...(typeof fecha_postulacion === "string" ? { fecha_postulacion } : {}),
  };
}

/**
 * Postula al usuario con sesión a una publicación de arrendador. El servidor
 * acepta `motivo_postulante` (por qué quiere el cupo) como dato opcional: si va vacío
 * se omite el body, porque un motivo vacío lo rechaza con 422.
 */
export async function postularAPublicacion(
  idPublicacion: number,
  motivo?: string | null,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoPostulacion> {
  if (!esEnteroPositivo(idPublicacion)) {
    return {
      exito: false,
      codigo: "peticion_invalida",
      error: "No pudimos identificar la publicación a la que quieres postular.",
    };
  }

  if (motivo !== undefined && motivo !== null && typeof motivo !== "string") {
    return { exito: false, codigo: "peticion_invalida", error: "El motivo no es válido." };
  }
  const motivoLimpio = typeof motivo === "string" ? motivo.trim() : "";
  if (motivoLimpio.length > MAX_LARGO_MOTIVO_POSTULACION) {
    return {
      exito: false,
      codigo: "peticion_invalida",
      error: `El motivo puede tener hasta ${MAX_LARGO_MOTIVO_POSTULACION} caracteres.`,
    };
  }

  const resultado = await enviar(rutaPostular(idPublicacion), {
    metodo: "POST",
    // Sin motivo no se envía body: el servidor lo trata como opcional, pero no acepta uno vacío.
    ...(motivoLimpio ? { cuerpo: { motivo_postulante: motivoLimpio } } : {}),
  });
  if (!resultado.exito) return resultado;

  // Solo un 201 válido cuenta como postulación creada; otro 2xx no se da por bueno.
  const creada = resultado.estadoHttp === 201 ? leerPostulacionCreada(resultado.datos) : null;
  if (!creada) return respuestaInvalida(resultado.estadoHttp);
  return { exito: true, datos: creada, estadoHttp: resultado.estadoHttp };
}

/**
 * Como `postularAPublicacion`, pero si el resultado es ambiguo (corte de red,
 * tiempo agotado, respuesta ilegible) consulta "mis postulaciones" antes de dar un
 * error: si ya hay una postulación abierta a esa publicación, la envió el intento
 * anterior y no hay que repetirla. Así no se crea una segunda.
 */
export async function postularConVerificacion(
  idPublicacion: number,
  motivo?: string | null,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoPostulacion> {
  const resultado = await postularAPublicacion(idPublicacion, motivo, enviar);
  if (resultado.exito || !esResultadoAmbiguo(resultado)) return resultado;

  const consulta = await obtenerMisPostulaciones({}, enviar);
  if (!consulta.exito) return resultado; // sin poder verificar, se conserva el aviso de "revisa antes de reintentar"

  const abierta = consulta.datos.items.find(
    (p) => p.idPublicacion === idPublicacion && puedeRetirarse(p.estado),
  );
  if (!abierta) return resultado;
  return {
    exito: true,
    estadoHttp: 200,
    datos: {
      id_postulacion: abierta.idPostulacion,
      id_publicacion: abierta.idPublicacion,
      // La app solo muestra el estado que informa el servidor.
      estado: abierta.estado,
      fecha_postulacion: abierta.fechaPostulacion,
    },
  };
}

// ---------------------------------------------------------------------------
// Mis postulaciones (M4-C11), con cursor
// ---------------------------------------------------------------------------

export const RUTA_MIS_POSTULACIONES = "/api/postulaciones/mias";

export interface OpcionesMisPostulaciones {
  /** Cursor opaco de la página anterior (`siguiente_cursor`). */
  cursor?: string;
  /** 1–100; por defecto el servidor usa 20. */
  limite?: number;
  estado?: EstadoPostulacion;
}

export type ResultadoMisPostulaciones =
  | { exito: true; datos: PaginaPostulaciones; estadoHttp: number }
  | ErrorHttp;

function rutaMisPostulaciones(opciones: OpcionesMisPostulaciones): string | null {
  const parametros: string[] = [];
  if (opciones.limite !== undefined) {
    if (!Number.isInteger(opciones.limite) || opciones.limite < 1 || opciones.limite > 100) return null;
    parametros.push(`limite=${opciones.limite}`);
  }
  if (opciones.estado !== undefined) {
    if (!ESTADOS_POSTULACION.includes(opciones.estado)) return null;
    parametros.push(`estado=${encodeURIComponent(opciones.estado)}`);
  }
  if (opciones.cursor !== undefined) {
    if (typeof opciones.cursor !== "string" || !opciones.cursor) return null;
    parametros.push(`cursor=${encodeURIComponent(opciones.cursor)}`);
  }
  return parametros.length ? `${RUTA_MIS_POSTULACIONES}?${parametros.join("&")}` : RUTA_MIS_POSTULACIONES;
}

/** Una página de las postulaciones de la persona con sesión, de la más reciente a la más antigua. */
export async function obtenerMisPostulaciones(
  opciones: OpcionesMisPostulaciones = {},
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoMisPostulaciones> {
  const ruta = rutaMisPostulaciones(opciones);
  if (!ruta) {
    return {
      exito: false,
      codigo: "peticion_invalida",
      error: "Los filtros de la consulta no son válidos.",
    };
  }

  const resultado = await enviar(ruta);
  if (!resultado.exito) return resultado;

  // Contrato 1.5: { items, siguiente_cursor } (null al terminar). Listado todavía responde
  // un arreglo simple (hasta 100, sin paginar): se acepta como una única página.
  const cuerpo = resultado.datos;
  let items: unknown;
  let siguiente_cursor: unknown = null;
  if (Array.isArray(cuerpo)) {
    items = cuerpo;
  } else if (typeof cuerpo === "object" && cuerpo !== null) {
    ({ items, siguiente_cursor } = cuerpo as Record<string, unknown>);
  } else {
    return respuestaInvalida(resultado.estadoHttp);
  }
  if (!Array.isArray(items)) return respuestaInvalida(resultado.estadoHttp);
  if (siguiente_cursor !== null && (typeof siguiente_cursor !== "string" || !siguiente_cursor)) {
    return respuestaInvalida(resultado.estadoHttp);
  }

  const postulaciones: Postulacion[] = [];
  for (const fila of items) {
    const postulacion = leerPostulacion(fila);
    // Una fila ilegible invalida toda la respuesta: no se muestra una lista a medias.
    if (!postulacion) return respuestaInvalida(resultado.estadoHttp);
    postulaciones.push(postulacion);
  }
  return {
    exito: true,
    datos: { items: postulaciones, siguienteCursor: siguiente_cursor },
    estadoHttp: resultado.estadoHttp,
  };
}

// ---------------------------------------------------------------------------
// Detalle y retiro (M4S3-C03)
// ---------------------------------------------------------------------------

export const rutaPostulacion = (idPostulacion: number): string =>
  `/api/postulaciones/${idPostulacion}`;
export const rutaRetiro = (idPostulacion: number): string =>
  `/api/postulaciones/${idPostulacion}/retiro`;

export type ResultadoPostulacionDetalle =
  | { exito: true; datos: Postulacion; estadoHttp: number }
  | ErrorHttp;

const idInvalido = (): ErrorHttp => ({
  exito: false,
  codigo: "peticion_invalida",
  error: "No pudimos identificar la postulación.",
});

/** GET /api/postulaciones/{id}. El historial de cambios de estado no se interpreta todavía. */
export async function obtenerPostulacion(
  idPostulacion: number,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoPostulacionDetalle> {
  if (!esEnteroPositivo(idPostulacion)) return idInvalido();
  const resultado = await enviar(rutaPostulacion(idPostulacion));
  if (!resultado.exito) return resultado;

  const postulacion = leerPostulacion(resultado.datos);
  // Pedir la postulación 7 y recibir otra no es una respuesta válida.
  if (!postulacion || postulacion.idPostulacion !== idPostulacion) {
    return respuestaInvalida(resultado.estadoHttp);
  }
  return { exito: true, datos: postulacion, estadoHttp: resultado.estadoHttp };
}

export type ResultadoRetiro =
  | { exito: true; datos: Postulacion; estadoHttp: number }
  | ErrorHttp;

/**
 * POST /api/postulaciones/{id}/retiro. Solo Pendiente o Preseleccionada pueden
 * retirarse; el servidor decide y responde 409 `estado_invalido` en otro caso.
 *
 * Si la respuesta es ambigua (corte, tiempo agotado, cuerpo ilegible), NO se repite
 * el POST: se consulta la postulación. Con estado Cancelada el retiro se aplicó;
 * con Pendiente o Preseleccionada no se aplicó y se devuelve el error original, de
 * modo que reintentar es seguro.
 */
export async function retirarPostulacion(
  idPostulacion: number,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoRetiro> {
  if (!esEnteroPositivo(idPostulacion)) return idInvalido();

  const resultado = await enviar(rutaRetiro(idPostulacion), { metodo: "POST" });

  if (resultado.exito) {
    const retirada = leerPostulacion(resultado.datos);
    if (retirada && retirada.idPostulacion === idPostulacion && retirada.estado === "Cancelada") {
      return { exito: true, datos: retirada, estadoHttp: resultado.estadoHttp };
    }
    // 2xx sin una postulación Cancelada legible: se comprueba en el servidor.
    return verificarRetiro(idPostulacion, respuestaInvalida(resultado.estadoHttp), enviar);
  }

  if (!esResultadoAmbiguo(resultado)) return resultado;
  return verificarRetiro(idPostulacion, resultado, enviar);
}

async function verificarRetiro(
  idPostulacion: number,
  original: ErrorHttp,
  enviar: EnviarPostulacion,
): Promise<ResultadoRetiro> {
  const consulta = await obtenerPostulacion(idPostulacion, enviar);
  if (consulta.exito && consulta.datos.estado === "Cancelada") {
    return { exito: true, datos: consulta.datos, estadoHttp: consulta.estadoHttp };
  }
  return original;
}

// ---------------------------------------------------------------------------
// Postulantes y decisión del arrendador (M4S3-C04)
// ---------------------------------------------------------------------------

export const rutaPostulantes = (idPublicacion: number): string =>
  `/api/publicaciones/${idPublicacion}/postulantes`;
export const rutaDecision = (idPostulacion: number): string =>
  `/api/postulaciones/${idPostulacion}/estado`;

/** Decisiones que el dueño puede tomar (contrato 4.2); Cancelada nunca es manual. */
export type DecisionDueno = "Preseleccionada" | "Aceptada" | "Rechazada";

/** Transiciones permitidas: Pendiente → Preseleccionada o Rechazada; Preseleccionada → Aceptada o Rechazada. */
export const DECISIONES_POR_ESTADO: Readonly<Record<EstadoPostulacion, readonly DecisionDueno[]>> = {
  Pendiente: ["Preseleccionada", "Rechazada"],
  Preseleccionada: ["Aceptada", "Rechazada"],
  Aceptada: [],
  Rechazada: [],
  Cancelada: [],
};

export const decisionesPosibles = (estado: EstadoPostulacion): readonly DecisionDueno[] =>
  DECISIONES_POR_ESTADO[estado];

/** Contrato (formularios): el motivo del arrendador tiene como máximo 500 caracteres. */
export const MAX_LARGO_MOTIVO_DECISION = 500;

const UUID_CANONICO = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function textoNoVacio(valor: unknown): string | undefined {
  return typeof valor === "string" && valor.trim() ? valor.trim() : undefined;
}

function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}

/**
 * Una postulación más el resumen público del postulante. El resumen puede venir plano
 * (`nombre`) o dentro de `postulante`/`usuario`; si no viene, la pantalla usa el id.
 */
export function leerPostulante(fila: unknown): Postulante | null {
  const base = leerPostulacion(fila);
  if (!base) return null;
  const f = fila as Record<string, unknown>;
  const resumen = objeto(f.postulante) ?? objeto(f.usuario) ?? objeto(f.resumen) ?? {};

  const nombre = textoNoVacio(f.nombre) ?? textoNoVacio(resumen.nombre);
  const edadCruda = f.edad ?? resumen.edad;
  const edad =
    typeof edadCruda === "number" && Number.isSafeInteger(edadCruda) && edadCruda >= 0 ? edadCruda : undefined;
  const fotoUrl =
    textoNoVacio(f.foto_url) ?? textoNoVacio(resumen.foto_url) ?? textoNoVacio(resumen.foto);

  const op = objeto(f.operacion);
  const operacion =
    op && typeof op.estado === "string" && op.estado
      ? {
          estado: op.estado,
          ...(typeof op.id_operacion === "string" && op.id_operacion ? { idOperacion: op.id_operacion } : {}),
          ...(typeof op.codigo_error === "string" && op.codigo_error ? { codigoError: op.codigo_error } : {}),
        }
      : undefined;

  return {
    ...base,
    ...(nombre ? { nombre } : {}),
    ...(edad !== undefined ? { edad } : {}),
    ...(fotoUrl ? { fotoUrl } : {}),
    incorporacionPendiente: f.incorporacion_pendiente === true,
    ...(operacion ? { operacion } : {}),
  };
}

export interface OpcionesPostulantes {
  /** Cursor opaco de la página anterior (`siguiente_cursor`). */
  cursor?: string;
  /** 1–100; por defecto el servidor usa 20. */
  limite?: number;
  estado?: EstadoPostulacion;
}

export type ResultadoPostulantes =
  | { exito: true; datos: PaginaPostulantes; estadoHttp: number }
  | ErrorHttp;

function rutaListaPostulantes(idPublicacion: number, opciones: OpcionesPostulantes): string | null {
  const parametros: string[] = [];
  if (opciones.limite !== undefined) {
    if (!Number.isInteger(opciones.limite) || opciones.limite < 1 || opciones.limite > 100) return null;
    parametros.push(`limite=${opciones.limite}`);
  }
  if (opciones.estado !== undefined) {
    if (!ESTADOS_POSTULACION.includes(opciones.estado)) return null;
    parametros.push(`estado=${encodeURIComponent(opciones.estado)}`);
  }
  if (opciones.cursor !== undefined) {
    if (typeof opciones.cursor !== "string" || !opciones.cursor) return null;
    parametros.push(`cursor=${encodeURIComponent(opciones.cursor)}`);
  }
  const base = rutaPostulantes(idPublicacion);
  return parametros.length ? `${base}?${parametros.join("&")}` : base;
}

/**
 * GET /api/publicaciones/{id}/postulantes (solo el dueño). Acepta `{ items,
 * siguiente_cursor }` y también el arreglo simple que Listado responde hoy, que se
 * trata como una sola página. Una fila ilegible invalida toda la respuesta.
 */
export async function listarPostulantes(
  idPublicacion: number,
  opciones: OpcionesPostulantes = {},
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoPostulantes> {
  const ruta = esEnteroPositivo(idPublicacion) ? rutaListaPostulantes(idPublicacion, opciones) : null;
  if (!ruta) {
    return {
      exito: false,
      codigo: "peticion_invalida",
      error: "Los datos de la consulta de postulantes no son válidos.",
    };
  }

  const resultado = await enviar(ruta);
  if (!resultado.exito) return resultado;

  const cuerpo = resultado.datos;
  let items: unknown;
  let siguiente_cursor: unknown = null;
  if (Array.isArray(cuerpo)) {
    items = cuerpo;
  } else if (typeof cuerpo === "object" && cuerpo !== null) {
    ({ items, siguiente_cursor } = cuerpo as Record<string, unknown>);
  } else {
    return respuestaInvalida(resultado.estadoHttp);
  }
  if (!Array.isArray(items)) return respuestaInvalida(resultado.estadoHttp);
  if (siguiente_cursor !== null && (typeof siguiente_cursor !== "string" || !siguiente_cursor)) {
    return respuestaInvalida(resultado.estadoHttp);
  }

  const postulantes: Postulante[] = [];
  for (const fila of items) {
    const postulante = leerPostulante(fila);
    if (!postulante) return respuestaInvalida(resultado.estadoHttp);
    postulantes.push(postulante);
  }
  return {
    exito: true,
    datos: { items: postulantes, siguienteCursor: siguiente_cursor },
    estadoHttp: resultado.estadoHttp,
  };
}

export type ResultadoPostulante =
  | { exito: true; datos: Postulante; estadoHttp: number }
  | ErrorHttp;

/** GET /api/postulaciones/{id} con los campos de la operación de aceptación. */
export async function obtenerPostulante(
  idPostulacion: number,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoPostulante> {
  if (!esEnteroPositivo(idPostulacion)) return idInvalido();
  const resultado = await enviar(rutaPostulacion(idPostulacion));
  if (!resultado.exito) return resultado;

  const postulante = leerPostulante(resultado.datos);
  if (!postulante || postulante.idPostulacion !== idPostulacion) {
    return respuestaInvalida(resultado.estadoHttp);
  }
  return { exito: true, datos: postulante, estadoHttp: resultado.estadoHttp };
}

export interface SolicitudDecision {
  /** Estado que la pantalla muestra ahora; sirve para no enviar una transición imposible. */
  desde: EstadoPostulacion;
  decision: DecisionDueno;
  /** Obligatorio al rechazar; opcional al preseleccionar o aceptar (≤ 500). */
  motivo?: string;
  /** UUID canónico, obligatorio al aceptar: el mismo valor en cada reintento del mismo gesto. */
  clave?: string;
}

export type ResultadoDecision =
  | {
      exito: true;
      /** true: el servidor aún no confirma el ingreso; la postulación no está Aceptada. */
      pendiente: boolean;
      datos: Postulante;
      estadoHttp: number;
    }
  | ErrorHttp;

const peticionInvalida = (error: string): ErrorHttp => ({
  exito: false,
  codigo: "peticion_invalida",
  error,
});

/**
 * PATCH /api/postulaciones/{id}/estado (solo el dueño).
 *
 * - Valida antes de enviar: transición permitida, motivo al rechazar y clave UUID al aceptar.
 * - Aceptar manda `Idempotency-Key`; reintentar con la misma clave no incorpora dos veces.
 * - Un 202 (o una respuesta con la incorporación pendiente) NO es Aceptada: se devuelve
 *   `pendiente: true` y la pantalla consulta el estado real.
 * - Si la respuesta es ambigua (corte, tiempo agotado, cuerpo ilegible) se consulta la
 *   postulación en vez de suponer: si ya tiene la decisión, es éxito; si no, se devuelve
 *   el error original para que reintentar sea seguro.
 */
export async function decidirPostulacion(
  idPostulacion: number,
  solicitud: SolicitudDecision,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoDecision> {
  if (!esEnteroPositivo(idPostulacion)) return idInvalido();

  const { desde, decision } = solicitud;
  if (!decisionesPosibles(desde).includes(decision)) {
    return peticionInvalida("Esta postulación ya no admite esa decisión.");
  }
  const motivo = typeof solicitud.motivo === "string" ? solicitud.motivo.trim() : "";
  if (decision === "Rechazada" && !motivo) return peticionInvalida("Indica un motivo para rechazar.");
  if (motivo.length > MAX_LARGO_MOTIVO_DECISION) {
    return peticionInvalida(`El motivo admite hasta ${MAX_LARGO_MOTIVO_DECISION} caracteres.`);
  }
  if (decision === "Aceptada" && !(typeof solicitud.clave === "string" && UUID_CANONICO.test(solicitud.clave))) {
    return peticionInvalida("No pudimos preparar la aceptación. Inténtalo de nuevo.");
  }

  const resultado = await enviar(rutaDecision(idPostulacion), {
    metodo: "PATCH",
    cuerpo: { estado: decision, ...(motivo ? { motivo } : {}) },
    ...(decision === "Aceptada" ? { headers: { "Idempotency-Key": solicitud.clave as string } } : {}),
  });

  if (!resultado.exito) {
    if (!esResultadoAmbiguo(resultado)) return resultado;
    return verificarDecision(idPostulacion, decision, resultado, enviar);
  }

  const leida = leerPostulante(resultado.datos);
  if (!leida || leida.idPostulacion !== idPostulacion) {
    return verificarDecision(idPostulacion, decision, respuestaInvalida(resultado.estadoHttp), enviar);
  }
  if (leida.estado === decision) {
    return { exito: true, pendiente: false, datos: leida, estadoHttp: resultado.estadoHttp };
  }
  if (decision === "Aceptada" && (resultado.estadoHttp === 202 || leida.incorporacionPendiente)) {
    return { exito: true, pendiente: true, datos: leida, estadoHttp: resultado.estadoHttp };
  }
  // 2xx pero el estado no coincide con lo pedido: se comprueba en el servidor.
  return verificarDecision(idPostulacion, decision, respuestaInvalida(resultado.estadoHttp), enviar);
}

async function verificarDecision(
  idPostulacion: number,
  decision: DecisionDueno,
  original: ErrorHttp,
  enviar: EnviarPostulacion,
): Promise<ResultadoDecision> {
  const consulta = await obtenerPostulante(idPostulacion, enviar);
  if (!consulta.exito) return original;
  if (consulta.datos.estado === decision) {
    return { exito: true, pendiente: false, datos: consulta.datos, estadoHttp: consulta.estadoHttp };
  }
  if (decision === "Aceptada" && consulta.datos.incorporacionPendiente) {
    return { exito: true, pendiente: true, datos: consulta.datos, estadoHttp: consulta.estadoHttp };
  }
  return original;
}

export interface CuposAviso {
  /** Cupos libres; null si el servidor no lo informa. */
  disponibles: number | null;
  totales: number;
  cerrada: boolean;
}

export type ResultadoCuposAviso = { exito: true; datos: CuposAviso; estadoHttp: number } | ErrorHttp;

/**
 * GET /api/publicaciones/{id}: solo los cupos y el estado del aviso, para mostrarlos junto a
 * los postulantes. Lee el detalle sin depender de la pantalla de "Mis publicaciones".
 */
export async function consultarCuposAviso(
  idPublicacion: number,
  enviar: EnviarPostulacion = solicitarJson,
): Promise<ResultadoCuposAviso> {
  if (!esEnteroPositivo(idPublicacion)) return idInvalido();
  const resultado = await enviar(`/api/publicaciones/${idPublicacion}`);
  if (!resultado.exito) return resultado;

  const crudo = resultado.datos as Record<string, unknown> | null;
  if (typeof crudo !== "object" || crudo === null) return respuestaInvalida(resultado.estadoHttp);
  const totales = crudo.cupos_totales;
  const disponibles = crudo.cupos_disponibles;
  if (typeof totales !== "number" || !Number.isInteger(totales) || totales < 0) {
    return respuestaInvalida(resultado.estadoHttp);
  }
  return {
    exito: true,
    estadoHttp: resultado.estadoHttp,
    datos: {
      totales,
      disponibles: typeof disponibles === "number" && Number.isInteger(disponibles) ? disponibles : null,
      cerrada: crudo.estado === "Cerrada",
    },
  };
}
