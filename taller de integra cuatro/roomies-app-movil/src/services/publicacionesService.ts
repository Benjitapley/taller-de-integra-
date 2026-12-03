import { ENVIAR_DETALLE_MASCOTAS, ENVIAR_ENLACE_REFERENCIA } from "@/constants/camposPublicacion";
import {
  CAMPO_REGLAS_LISTADO,
  CATEGORIA_LISTADO,
  ESTADO_HTTP_CREADA,
  MAX_CARACTERES_REGLA,
  MAX_IMAGENES_ARRENDADOR,
  MAX_LARGO_UBICACION,
  MAX_REGLAS_ARRENDADOR,
  PRECIO_MAXIMO,
  TIPO_VIVIENDA_API_LISTADO,
} from "@/constants/contratoPublicacion";
import { solicitarFormulario, solicitarJson } from "@/services/httpClient";
import { LIMITE_PAGINA, leerPaginaCursor, parametrosCursor } from "@/utils/paginacionCursor";
import { publicacionesMock } from "@/mocks/publicaciones";
import type { ErrorHttp } from "@/types/Http";
import type {
  CategoriaPublicacionDto,
  PublicacionArrendadorCreateDto,
  PublicacionCompartidaCreateDto,
  PublicacionCreadaResponse,
  PublicacionCreateBaseDto,
} from "@/types/api/PublicacionCreateDto";
import type {
  FormularioPublicacionValores,
  TipoPublicacion,
  TipoVivienda,
  Publicacion,
} from "@/types/Publicacion";

// Las banderas ENVIAR_* viven en constants/camposPublicacion.ts: también las usan
// el formulario y la vista previa.
export { ENVIAR_DETALLE_MASCOTAS, ENVIAR_ENLACE_REFERENCIA };

// Servicio de publicaciones. Este archivo es compartido con la búsqueda
// (M4-B07, M4-B08): las funciones de listado y detalle se agregan aquí, no en
// un segundo servicio. M4-C07 cubre la creación; B08-B10 conservan por ahora
// su fuente demostrativa hasta confirmar y conectar el contrato de consulta.
//
// Las llamadas salen por el cliente HTTP único (`solicitarFormulario`, M4-A07), que
// agrega el Bearer de la sesión de Supabase. Ese cliente nunca lanza: aquí tampoco; el resultado es
// `exito: true` con los datos, o el `ErrorHttp` tal cual.
//
// CONTRATO REAL (listado-applications-service, app/api/routes.py): la creación
// es UNA sola ruta, POST /api/publicaciones, y recibe un FORMULARIO (multipart),
// no JSON. El origen va en el campo `tipo`, no en la ruta. Las rutas separadas
// /publicaciones/arrendador y /compartidas del backlog no existen.

// Rutas (endpoints). Hoy son la misma; se deja por origen para separarlas con un
// solo cambio si TI2 crea las rutas del backlog.
export const RUTA_CREAR_PUBLICACION: Record<TipoPublicacion, string> = {
  Arrendador: "/api/publicaciones",
  Compartida: "/api/publicaciones",
};

/**
 * La API pide `categoria` ("busco" | "ofrezco") además del origen. En la app
 * son lo mismo: quien publica un arriendo lo ofrece; quien comparte una
 * oportunidad busca con quién arrendarla.
 */
export const CATEGORIA_POR_ORIGEN: Record<TipoPublicacion, CategoriaPublicacionDto> = {
  Arrendador: "ofrezco",
  Compartida: "busco",
};

/**
 * Lo que se usa de `solicitarFormulario` (M4-A07). La creación se envía como
 * multipart (FormData en `cuerpo`), no como JSON. Las pruebas pueden pasar una versión
 * simulada.
 */
export type EnviarFormulario = typeof solicitarFormulario;

export type ResultadoCreacionPublicacion =
  | { exito: true; datos: PublicacionCreadaResponse; estadoHttp: number }
  | ErrorHttp;

/** Ruta y body ya armados para un origen. */
export type SolicitudCreacionPublicacion =
  | { origen: "Arrendador"; ruta: string; cuerpo: PublicacionArrendadorCreateDto }
  | { origen: "Compartida"; ruta: string; cuerpo: PublicacionCompartidaCreateDto };

/** El formulario llegó con datos que no se pueden convertir en un payload. */
export class PayloadPublicacionInvalidoError extends Error {
  readonly campo: keyof FormularioPublicacionValores;

  constructor(campo: keyof FormularioPublicacionValores) {
    super(`No se puede armar la solicitud: el campo "${campo}" no es válido.`);
    this.name = "PayloadPublicacionInvalidoError";
    this.campo = campo;
  }
}

function textoObligatorio(valores: FormularioPublicacionValores, campo: "titulo" | "descripcion"): string {
  const texto = valores[campo].trim();
  if (!texto) throw new PayloadPublicacionInvalidoError(campo);
  return texto;
}

function tipoViviendaObligatorio(
  valores: FormularioPublicacionValores,
): TipoVivienda {
  if (!valores.tipoVivienda) throw new PayloadPublicacionInvalidoError("tipoVivienda");
  return valores.tipoVivienda;
}

function enteroRango(texto: string, campo: keyof FormularioPublicacionValores, min: number, max: number): number {
  const numero = Number(texto.trim());
  if (!/^\d+$/.test(texto.trim()) || !Number.isSafeInteger(numero) || numero < min || numero > max) {
    throw new PayloadPublicacionInvalidoError(campo);
  }
  return numero;
}

function reglasLimpias(valores: FormularioPublicacionValores): string[] {
  const reglas = valores.reglas.map((regla) => regla.trim()).filter(Boolean);
  if (reglas.length > MAX_REGLAS_ARRENDADOR || reglas.some((regla) => regla.length > MAX_CARACTERES_REGLA)) {
    throw new PayloadPublicacionInvalidoError("reglas");
  }
  return reglas;
}

/**
 * Transforma el estado del formulario en la solicitud: nombres en snake_case,
 * números como número y el origen en `tipo` (que el servicio exige).
 *
 * Función pura: no envía nada. Asume un formulario que ya pasó
 * `validarFormularioPublicacion` y lanza `PayloadPublicacionInvalidoError`
 * si no es así. Las reglas de negocio (límite de cupos activos, etc.) las
 * valida el backend.
 */
export function armarSolicitudCreacion(
  valores: FormularioPublicacionValores,
): SolicitudCreacionPublicacion {
  const base: PublicacionCreateBaseDto = {
    titulo: textoObligatorio(valores, "titulo"),
    descripcion: textoObligatorio(valores, "descripcion"),
    precio: enteroRango(valores.precio, "precio", 0, PRECIO_MAXIMO),
    id_region: enteroRango(valores.idRegion, "idRegion", 1, Number.MAX_SAFE_INTEGER),
    id_comuna: enteroRango(valores.idComuna, "idComuna", 1, Number.MAX_SAFE_INTEGER),
    tipo_vivienda: tipoViviendaObligatorio(valores),
    cupos_totales: enteroRango(valores.cupos, "cupos", 1, 2_147_483_647),
    mascota: valores.aceptaMascotas ? "si" : "no",
  };

  if (valores.tipo === "Arrendador") {
    const ubicacion = [valores.nombreComuna, valores.nombreRegion]
      .map((parte) => parte.trim()).filter(Boolean).join(", ").slice(0, MAX_LARGO_UBICACION);
    if (!ubicacion) throw new PayloadPublicacionInvalidoError("nombreComuna");
    const reglas = reglasLimpias(valores);
    return {
      origen: "Arrendador",
      ruta: RUTA_CREAR_PUBLICACION.Arrendador,
      cuerpo: {
        ...base,
        tipo_vivienda: TIPO_VIVIENDA_API_LISTADO[tipoViviendaObligatorio(valores)],
        tipo: "Arrendador",
        categoria: CATEGORIA_LISTADO,
        ubicacion,
        ...(reglas.length ? { [CAMPO_REGLAS_LISTADO]: reglas } : {}),
      },
    };
  }

  const enlace = valores.enlaceReferencia.trim();
  return {
    origen: "Compartida",
    ruta: RUTA_CREAR_PUBLICACION.Compartida,
    cuerpo: {
      ...base,
      tipo: "Compartida",
      ...(ENVIAR_ENLACE_REFERENCIA && enlace ? { enlace_referencia: enlace } : {}),
    },
  };
}

/**
 * Pasa el body a los campos del formulario multipart. El servidor lee todo como
 * texto: números y booleanos se escriben como texto ("true"/"false" para
 * `permitir_comentarios`), las listas como JSON y lo que no tiene valor se omite.
 * Función pura sobre el body ya armado; no valida nada.
 */
export function cuerpoAFormulario(cuerpo: object): FormData {
  const formulario = new FormData();
  for (const [campo, valor] of Object.entries(cuerpo)) {
    if (valor === undefined || valor === null) continue;
    formulario.append(
      campo,
      Array.isArray(valor) ? JSON.stringify(valor) : String(valor),
    );
  }
  return formulario;
}

const TIPOS_IMAGEN: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

// Listado espera una imagen por campo `imagenes`; el contrato admite hasta cinco.
function adjuntarImagenes(formulario: FormData, uris: string[]): void {
  uris.forEach((uri, indice) => {
  const extension = uri.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  const conocida = extension in TIPOS_IMAGEN;
  formulario.append("imagenes", {
    uri,
    name: `foto-${indice + 1}.${conocida ? extension : "jpg"}`,
    type: conocida ? TIPOS_IMAGEN[extension] : "image/jpeg",
  } as unknown as Blob);
  });
}

// `datos` llega como unknown: JSON válido no es una respuesta válida.
function leerPublicacionCreada(datos: unknown): PublicacionCreadaResponse | null {
  if (typeof datos !== "object" || datos === null) return null;
  const registro = datos as Record<string, unknown>;
  const id = registro.id_publicacion ?? registro.id;
  const mensaje = registro.mensaje;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return null;
  return typeof mensaje === "string" ? { id, mensaje } : { id };
}

async function enviarSolicitud(
  solicitud: SolicitudCreacionPublicacion,
  enviar: EnviarFormulario,
  imagenesUris: string[],
): Promise<ResultadoCreacionPublicacion> {
  const formulario = cuerpoAFormulario(solicitud.cuerpo);
  if (imagenesUris.length) adjuntarImagenes(formulario, imagenesUris);

  const resultado = await enviar(solicitud.ruta, {
    metodo: "POST",
    cuerpo: formulario,
  });
  if (!resultado.exito) return resultado;

  if (resultado.estadoHttp !== ESTADO_HTTP_CREADA) {
    return { exito: false, codigo: "respuesta_invalida", error: "El servicio no confirmó la creación de la publicación.", estadoHttp: resultado.estadoHttp };
  }

  const creada = leerPublicacionCreada(resultado.datos);
  if (!creada) {
    return {
      exito: false,
      codigo: "respuesta_invalida",
      error: "El servicio respondió algo que no pudimos interpretar.",
      estadoHttp: resultado.estadoHttp,
    };
  }
  return { exito: true, datos: creada, estadoHttp: resultado.estadoHttp };
}

/**
 * Crea la publicación según el origen del formulario (la usa M4-C08).
 * `imagenUri`: foto principal opcional; el servicio guarda una sola imagen.
 */
export async function crearPublicacion(
  valores: FormularioPublicacionValores,
  enviar: EnviarFormulario = solicitarFormulario,
  imagenesUris: string[] = [],
): Promise<ResultadoCreacionPublicacion> {
  let solicitud: SolicitudCreacionPublicacion;
  try {
    solicitud = armarSolicitudCreacion(valores);
  } catch (error) {
    if (error instanceof PayloadPublicacionInvalidoError) {
      return {
        exito: false,
        codigo: "peticion_invalida",
        error: "Revisa los datos de la publicación antes de enviarla.",
      };
    }
    throw error;
  }
  if (imagenesUris.length > MAX_IMAGENES_ARRENDADOR) {
    return { exito: false, codigo: "peticion_invalida", error: `Puedes subir hasta ${MAX_IMAGENES_ARRENDADOR} fotos.` };
  }
  return enviarSolicitud(solicitud, enviar, imagenesUris);
}

export const TAMANO_PAGINA = LIMITE_PAGINA;

export interface FiltrosListado {
  consulta?: string;
  precioMax?: number;
  personas?: "1" | "2" | "3";
}

export type ResultadoListado =
  | { exito: true; publicaciones: Publicacion[]; siguienteCursor: string | null }
  | { exito: false; error: string };

const TIPOS_PUBLICACION: readonly TipoPublicacion[] = ["Arrendador", "Compartida"];
const ESTADOS_PUBLICACION: readonly Publicacion["estado"][] = ["Disponible", "Activa", "Cerrada"];

function adaptarPublicacionListado(dato: unknown, urlBase: string): Publicacion | null {
  if (typeof dato !== "object" || dato === null) return null;
  const p = dato as Record<string, unknown>;
  const precio = Number(p.precio);
  if (
    typeof p.id !== "number" || !Number.isSafeInteger(p.id) ||
    typeof p.titulo !== "string" || typeof p.descripcion !== "string" ||
    typeof p.ubicacion !== "string" || !Number.isFinite(precio) ||
    !TIPOS_PUBLICACION.includes(p.tipo as TipoPublicacion) ||
    !ESTADOS_PUBLICACION.includes(p.estado as Publicacion["estado"]) ||
    typeof p.cupos_totales !== "number" ||
    (typeof p.cupos_disponibles !== "number" && p.cupos_disponibles !== null)
  ) return null;

  const imagen = typeof p.imagen === "string" && p.imagen
    ? (/^https?:\/\//.test(p.imagen)
      ? p.imagen
      : `${urlBase.replace(/\/+$/, "")}${p.imagen.startsWith("/") ? "" : "/"}${p.imagen}`)
    : undefined;

  return {
    idPublicacion: p.id,
    ...(typeof p.id_propietario === "number" ? { idUsuario: p.id_propietario } : {}),
    tipo: p.tipo as TipoPublicacion,
    titulo: p.titulo,
    descripcion: p.descripcion,
    precio,
    ubicacion: p.ubicacion,
    estado: p.estado as Publicacion["estado"],
    cuposTotales: p.cupos_totales,
    cuposDisponibles: p.cupos_disponibles,
    ...(imagen ? { imagenPrincipalUrl: imagen } : {}),
  };
}

/** Listado público paginado por cursor; los filtros se aplican en el Gateway. */
export async function listarPublicaciones(
  filtros: FiltrosListado = {},
  cursor: string | null = null,
): Promise<ResultadoListado> {
  if (cursor !== null && (typeof cursor !== "string" || cursor.trim() === "")) {
    return { exito: false, error: "El cursor solicitado no es válido." };
  }

  const parametros = new URLSearchParams({ limite: String(TAMANO_PAGINA), ...parametrosCursor(cursor) });
  if (filtros.consulta?.trim()) parametros.set("consulta", filtros.consulta.trim());
  if (filtros.precioMax !== undefined) parametros.set("precio_max", String(filtros.precioMax));
  if (filtros.personas) parametros.set("personas", filtros.personas);

  const resultado = await solicitarJson(`/api/publicaciones?${parametros.toString()}`, { autenticada: false });
  if (!resultado.exito) return { exito: false, error: resultado.error };
  const pagina = leerPaginaCursor(resultado.datos, cursor);
  if (!pagina) return { exito: false, error: "El servicio devolvió el listado en un formato inesperado." };

  const urlBase = process.env.EXPO_PUBLIC_IMAGENES_URL?.trim()
    || process.env.EXPO_PUBLIC_API_URL?.trim()
    || "";
  const publicaciones = pagina.items
    .map((dato) => adaptarPublicacionListado(dato, urlBase));

  if (publicaciones.some((publicacion) => publicacion === null)) {
    return { exito: false, error: "El servicio devolvió publicaciones con un formato que la app no reconoce." };
  }

  return {
    exito: true,
    publicaciones: publicaciones as Publicacion[],
    siguienteCursor: pagina.siguienteCursor,
  };
}

export interface FiltrosArriendo {
  precioMin?: number;
  precioMax?: number;
  comuna?: string;
  habitaciones?: number;
}

/**
 * Fuente demostrativa de B08/B09. No envía solicitudes ni simula una sesión.
 * La consulta real deberá usar solicitarJson del cliente HTTP autenticado.
 * `habitaciones` queda pendiente: el modelo local no entrega ese dato.
 */
export async function obtenerPublicaciones(filtros: FiltrosArriendo = {}): Promise<Publicacion[]> {
  const zona = filtros.comuna?.trim().toLocaleLowerCase("es-CL");
  return publicacionesMock.filter((publicacion) =>
    (filtros.precioMin === undefined || publicacion.precio >= filtros.precioMin) &&
    (filtros.precioMax === undefined || publicacion.precio <= filtros.precioMax) &&
    (!zona || publicacion.ubicacion.toLocaleLowerCase("es-CL").includes(zona)),
  );
}

/** Consulta el detalle público o, con sesión, también los campos autorizados del propietario. */
export async function obtenerPublicacionPorId(
  id: string | number,
  autenticada = false,
): Promise<Publicacion | null> {
  const numero = Number(id);

  if (!Number.isSafeInteger(numero) || numero < 1) {
    return null;
  }

  let resultado = await solicitarJson(
    `/api/publicaciones/${numero}/detalle`,
    { autenticada },
  );

  // Si la sesión expiró entre la carga de la app y la apertura del aviso,
  // reintenta la lectura pública para conservar el acceso al detalle.
  if (!resultado.exito && autenticada && resultado.estadoHttp === 401) {
    resultado = await solicitarJson(`/api/publicaciones/${numero}/detalle`, { autenticada: false });
  }

  if (!resultado.exito) {
    if (resultado.estadoHttp === 404) return null;

    throw new Error(resultado.error);
  }

  const urlBase =
    process.env.EXPO_PUBLIC_IMAGENES_URL?.trim() ||
    process.env.EXPO_PUBLIC_API_URL?.trim() ||
    "";

  const publicacion = adaptarPublicacionListado(resultado.datos, urlBase);

  if (!publicacion) {
    throw new Error("La API devolvió el aviso con un formato inesperado.");
  }

  return publicacion;
}

export type ResultadoPropiedadPublicacion =
  | { exito: true; esPropietario: boolean }
  | { exito: false; error: string };

/** Usa la lista autenticada del usuario para detectar propiedad sin comparar UUID de Auth con ID de Roomies. */
export async function consultarPropiedadPublicacion(
  id: string | number,
): Promise<ResultadoPropiedadPublicacion> {
  const idPublicacion = Number(id);
  if (!Number.isSafeInteger(idPublicacion) || idPublicacion < 1) {
    return { exito: false, error: "El ID de la publicación no es válido." };
  }

  const resultado = await solicitarJson("/api/mis-publicaciones");
  if (!resultado.exito) return { exito: false, error: resultado.error };

  const datos = resultado.datos;
  const filas = Array.isArray(datos)
    ? datos
    : typeof datos === "object" && datos !== null
      ? ["publicaciones", "items", "resultados"].map((clave) => (datos as Record<string, unknown>)[clave]).find(Array.isArray)
      : null;

  if (!Array.isArray(filas)) {
    return { exito: false, error: "La API no devolvió la lista propia en el formato esperado." };
  }

  for (const fila of filas) {
    if (typeof fila !== "object" || fila === null) {
      return { exito: false, error: "La API devolvió una publicación propia inválida." };
    }
    const item = fila as Record<string, unknown>;
    const idFila = item.id_publicacion ?? item.idPublicacion ?? item.id;
    if (typeof idFila !== "number" || !Number.isSafeInteger(idFila) || idFila < 1) {
      return { exito: false, error: "La API no indicó el ID de una publicación propia." };
    }
    if (idFila === idPublicacion) return { exito: true, esPropietario: true };
  }

  return { exito: true, esPropietario: false };
}

export interface CuposPublicacion {
  estado: string;
  cuposTotales: number;
  cuposDisponibles: number;
}

export async function obtenerCuposPublicacion(
  id: string | number,
  autenticada = false,
): Promise<CuposPublicacion> {
  const numero = Number(id);
  if (!Number.isSafeInteger(numero) || numero < 1) throw new Error("El ID de la publicación no es válido.");

  let resultado = await solicitarJson(`/api/publicaciones/${numero}/cupos`, { autenticada });
  if (!resultado.exito && autenticada && resultado.estadoHttp === 401) {
    resultado = await solicitarJson(`/api/publicaciones/${numero}/cupos`, { autenticada: false });
  }
  if (!resultado.exito) throw new Error(resultado.error);
  if (typeof resultado.datos !== "object" || resultado.datos === null) {
    throw new Error("La API devolvió los cupos en un formato inesperado.");
  }

  const datos = resultado.datos as Record<string, unknown>;
  if (
    typeof datos.estado !== "string" ||
    typeof datos.cupos_totales !== "number" || !Number.isSafeInteger(datos.cupos_totales) ||
    typeof datos.cupos_disponibles !== "number" || !Number.isSafeInteger(datos.cupos_disponibles)
  ) throw new Error("La API devolvió los cupos en un formato inesperado.");

  return {
    estado: datos.estado,
    cuposTotales: datos.cupos_totales,
    cuposDisponibles: datos.cupos_disponibles,
  };
}

export type ResultadoMembresiaPublicacion =
  | { exito: true; esMiembro: boolean }
  | { exito: false; error: string };

/** Consulta el arriendo autenticado y compara el ID de publicación si el contrato lo incluye. */
export async function consultarMembresiaPublicacion(
  id: string | number,
): Promise<ResultadoMembresiaPublicacion> {
  const idPublicacion = Number(id);
  const resultado = await solicitarJson("/api/arriendos/mio");
  if (!resultado.exito) {
    if (resultado.estadoHttp === 404) return { exito: true, esMiembro: false };
    return { exito: false, error: resultado.error };
  }

  const datos = resultado.datos;
  if (datos === null) return { exito: true, esMiembro: false };
  const filas = Array.isArray(datos)
    ? datos
    : typeof datos === "object"
      ? [datos]
      : null;
  if (!filas) return { exito: false, error: "La API devolvió el arriendo en un formato inesperado." };

  let encontroIdPublicacion = false;
  for (const fila of filas) {
    if (typeof fila !== "object" || fila === null) continue;
    const registro = fila as Record<string, unknown>;
    const anidado = registro.arriendo;
    const fuente = typeof anidado === "object" && anidado !== null
      ? anidado as Record<string, unknown>
      : registro;
    const valor = fuente.id_publicacion ?? fuente.idPublicacion;
    if (typeof valor === "number" && Number.isSafeInteger(valor)) {
      encontroIdPublicacion = true;
      if (valor === idPublicacion) return { exito: true, esMiembro: true };
    }
  }

  return encontroIdPublicacion
    ? { exito: true, esMiembro: false }
    : { exito: false, error: "La respuesta de mi arriendo no incluye el ID de la publicación." };
}
