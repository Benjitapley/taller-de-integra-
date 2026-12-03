import { solicitarJson } from "@/services/httpClient";
import { obtenerComunas } from "@/services/regionesService";
import { errorConfiguracionPerfil, rutasPerfilPropio } from "@/services/provisionPerfilService";
import type { ErrorHttp, ResultadoHttp } from "@/types/Http";
import type { CambiosPerfilPropio, PerfilPropioTi2, PerfilPropioVista } from "@/types/Usuario";

/** Valida el DTO acordado con TI2 y lo convierte al modelo de la pantalla. */
export type AdaptadorPerfilPropio = (datos: unknown) => PerfilPropioVista | null;

export type ResultadoPerfilPropio =
  | { exito: true; perfil: PerfilPropioVista }
  | ErrorHttp
  | { exito: false; codigo: "contrato_pendiente"; error: string };

export const LIMITES_EDICION_PERFIL = {
  ocupacion: 100,
  ciudad: 100,
  breve_descripcion: 160,
  sobre_mi: 2000,
} as const;

export const LIMITES_PERFIL_ANTERIOR = { ...LIMITES_EDICION_PERFIL, breve_descripcion: 255, sobre_mi: 5000 };

export const ID_LA_ARAUCANIA = 9;
export const OCUPACIONES = ["Estudiante", "Trabajador", "Ambos"];
export const GENEROS = ["Hombre", "Mujer", "Otro", "Prefiero_no_indicarlo"];

export type BorradorPerfilPropio = Required<CambiosPerfilPropio> & Record<keyof typeof LIMITES_EDICION_PERFIL, string>;

export function crearBorradorPerfilPropio(perfil: PerfilPropioVista): BorradorPerfilPropio {
  return {
    ocupacion: perfil.ocupacion ?? "",
    genero: perfil.genero ?? null,
    id_region_interes: perfil.id_region_interes ?? null,
    id_comuna_interes: perfil.id_comuna_interes ?? null,
    ciudad: perfil.ubicacion ?? "",
    breve_descripcion: perfil.breveDescripcion ?? "",
    sobre_mi: perfil.bio ?? "",
  };
}

export function obtenerCambiosPerfilPropio(inicial: BorradorPerfilPropio, borrador: BorradorPerfilPropio): CambiosPerfilPropio {
  const cambios: CambiosPerfilPropio = {};
  for (const campo of Object.keys(LIMITES_EDICION_PERFIL) as (keyof typeof LIMITES_EDICION_PERFIL)[]) {
    const texto = borrador[campo].trim();
    if (texto !== inicial[campo].trim()) cambios[campo] = texto || null;
  }
  if (inicial.genero !== borrador.genero) cambios.genero = borrador.genero;
  if (inicial.id_region_interes !== borrador.id_region_interes) cambios.id_region_interes = borrador.id_region_interes;
  if (inicial.id_comuna_interes !== borrador.id_comuna_interes) cambios.id_comuna_interes = borrador.id_comuna_interes;
  return cambios;
}

export type ResultadoGuardarPerfil =
  | { exito: true; perfil: PerfilPropioVista }
  | { exito: false; guardado: boolean; error: string };

function esPerfilTi2(datos: unknown): datos is PerfilPropioTi2 {
  if (datos === null || typeof datos !== "object" || Array.isArray(datos)) return false;
  const valor = datos as Record<string, unknown>;
  if (typeof valor.nombre !== "string" || !valor.nombre.trim()) return false;
  if (valor.edad !== null && (typeof valor.edad !== "number" || !Number.isInteger(valor.edad) || valor.edad < 0 || valor.edad > 120)) return false;
  for (const campo of ["genero", "id_region_interes", "id_comuna_interes"]) {
    if (campo in valor && !esCambioValido(campo, valor[campo])) return false;
  }
  return ["ocupacion", "ciudad", "breve_descripcion", "sobre_mi", "foto_perfil"]
    .every((campo) => valor[campo] === null || typeof valor[campo] === "string");
}

function textoDisponible(valor: string | null): string | null {
  return valor?.trim() || null;
}

export function fotoDisponible(valor: string | null): string | null {
  const texto = textoDisponible(valor);
  if (!texto) return null;
  try {
    // Conservar una referencia de la API, sin inventar avatares ni rutas de imágenes.
    const url = texto.startsWith("/") && !texto.startsWith("//")
      ? new URL(texto, process.env.EXPO_PUBLIC_API_URL)
      : new URL(texto);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** Contrato publicado en SCRUM-77; campos ausentes de la API siguen no disponibles. */
export function adaptarPerfilTi2(datos: unknown): PerfilPropioVista | null {
  if (!esPerfilTi2(datos)) return null;
  return {
    genero: datos.genero,
    id_region_interes: datos.id_region_interes,
    id_comuna_interes: datos.id_comuna_interes,
    nombre: datos.nombre.trim(),
    email: null,
    fotoPerfilUrl: fotoDisponible(datos.foto_perfil),
    edad: datos.edad,
    ocupacion: textoDisponible(datos.ocupacion),
    ubicacion: textoDisponible(datos.ciudad),
    breveDescripcion: textoDisponible(datos.breve_descripcion),
    bio: textoDisponible(datos.sobre_mi),
    presupuesto: null,
    preferencias: null,
    buscaEn: null,
  };
}

/**
 * GET protegido mediante A07. El adaptador por defecto valida el contrato publicado;
 * un resultado de Auth no se utiliza como sustituto de un perfil de negocio.
 */
export async function consultarPerfilPropio(
  adaptar: AdaptadorPerfilPropio | null = adaptarPerfilTi2,
  identidadEsperada?: string,
): Promise<ResultadoPerfilPropio> {
  if (!adaptar) {
    return {
      exito: false,
      codigo: "contrato_pendiente",
      error: "La consulta de tu perfil todavía no está disponible. Inténtalo más tarde.",
    };
  }

  const rutas = rutasPerfilPropio();
  if (!rutas) return errorConfiguracionPerfil();
  const resultado = identidadEsperada
    ? await solicitarJson(rutas.consulta, { identidadEsperada })
    : await solicitarJson(rutas.consulta);
  const consulta = interpretarPerfil(resultado, adaptar);
  if (!consulta.exito || !consulta.perfil.id_region_interes || !consulta.perfil.id_comuna_interes) {
    return consulta;
  }

  let comunaInteres: string | null = null;
  try {
    const comunas = await obtenerComunas(consulta.perfil.id_region_interes);
    if (comunas.exito) {
      comunaInteres = comunas.datos.find(comuna => comuna.idComuna === consulta.perfil.id_comuna_interes)?.nombre ?? null;
    }
  } catch {
    // El perfil sigue disponible si el catálogo de comunas falla.
  }
  return { exito: true, perfil: { ...consulta.perfil, comunaInteres } };
}

export async function actualizarPerfilPropio(cambios: CambiosPerfilPropio, identidadEsperada: string): Promise<ResultadoGuardarPerfil> {
  const rutas = rutasPerfilPropio();
  if (!rutas) return { ...errorConfiguracionPerfil(), guardado: false };
  const canonico = rutas.consulta === "/api/usuarios/me";
  const campos = Object.entries(cambios);
  if (!identidadEsperada || !campos.length || campos.some(([campo, valor]) => (campo === "id_region_interes" && valor !== null && valor !== ID_LA_ARAUCANIA) || !esCambioValido(campo, valor, canonico))) {
    return { exito: false, guardado: false, error: "Revisa los campos editados antes de guardar tu perfil." };
  }

  const cuerpo = Object.fromEntries(campos.map(([campo, valor]) => [campo, typeof valor === "string" ? valor.trim() || null : valor]));
  const actualizacion = await solicitarJson(rutas.consulta, { metodo: "PATCH", cuerpo, identidadEsperada });

  // Un HTTP 200 confirma el guardado incluso si el cuerpo no se pudo leer.
  // El GET posterior es la fuente para actualizar los datos de la pantalla.
  if (actualizacion.estadoHttp !== 200) {
    return {
      exito: false, guardado: false,
      error: actualizacion.exito ? "No pudimos confirmar el guardado. Vuelve a consultar tu perfil." : actualizacion.error,
    };
  }

  const consulta = await consultarPerfilPropio(undefined, identidadEsperada);
  return consulta.exito ? consulta : { exito: false, guardado: true, error: consulta.error };
}

function esCambioValido(campo: string, valor: unknown, canonico = true): boolean {
  if (campo === "id_region_interes" || campo === "id_comuna_interes") {
    return canonico && (valor === null || (typeof valor === "number" && Number.isInteger(valor) && valor > 0 && valor <= 2147483647));
  }
  if (campo === "genero") return canonico && (valor === null || (typeof valor === "string" && GENEROS.includes(valor)));
  if (canonico && campo === "ocupacion") return valor === null || (typeof valor === "string" && OCUPACIONES.includes(valor));
  if (!Object.hasOwn(LIMITES_EDICION_PERFIL, campo)) return false;
  if (valor === null) return true;
  const limites = canonico ? LIMITES_EDICION_PERFIL : LIMITES_PERFIL_ANTERIOR;
  const maximo = limites[campo as keyof typeof LIMITES_EDICION_PERFIL];
  return typeof valor === "string" && !valor.includes("\0") && [...valor.trim()].length <= maximo;
}

function interpretarPerfil(resultado: ResultadoHttp, adaptar: AdaptadorPerfilPropio): ResultadoPerfilPropio {
  if (!resultado.exito) return resultado;

  try {
    const perfil = resultado.datos === null || resultado.estadoHttp !== 200
      ? null
      : adaptar(resultado.datos);
    if (perfil) return { exito: true, perfil };
  } catch {
    // No mostrar ni registrar el cuerpo o detalles internos del adaptador.
  }
  return {
    exito: false,
    codigo: "respuesta_invalida",
    error: "El servicio devolvió un perfil que no pudimos interpretar.",
    estadoHttp: resultado.estadoHttp,
  };
}
