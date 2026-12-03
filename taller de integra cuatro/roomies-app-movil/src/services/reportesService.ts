import { solicitarJson } from "@/services/httpClient";
import type { ErrorHttp } from "@/types/Http";

export const CATEGORIAS_REPORTE = ["Conducta inapropiada", "Incumplimiento de reglas", "Otro"] as const;
export const ESTADOS_REPORTE = ["Pendiente", "En_Revision", "Resuelto", "Descartado"] as const;
export type CategoriaReporte = typeof CATEGORIAS_REPORTE[number];
export type EstadoReporte = typeof ESTADOS_REPORTE[number];
export type TipoReporte = "Usuario" | "Publicacion";
export type ObjetivoReporte = { tipo: "usuario" | "publicacion"; id: number };
export interface Reporte {
  id: number;
  categoria: string;
  tipo: TipoReporte;
  descripcion: string;
  estado: EstadoReporte;
}
export interface PaginaReportes { items: Reporte[]; siguienteCursor: string | null }
type Resultado<T> = { exito: true; datos: T } | ErrorHttp;

function fallo(codigo: "peticion_invalida" | "respuesta_invalida", error: string): ErrorHttp {
  return { exito: false, codigo, error };
}

export function prepararReporte(objetivo: ObjetivoReporte, categoria: string, descripcion: string) {
  if (!Number.isSafeInteger(objetivo.id) || objetivo.id <= 0 || !["usuario", "publicacion"].includes(objetivo.tipo)) return null;
  const texto = descripcion.trim();
  if (!CATEGORIAS_REPORTE.includes(categoria as CategoriaReporte) || !texto || Array.from(texto).length > 1000) return null;
  return {
    [objetivo.tipo === "usuario" ? "id_usuario_objetivo" : "id_publicacion_objetivo"]: objetivo.id,
    categoria: categoria as CategoriaReporte,
    descripcion: texto,
  };
}

/** Proyección pública del DTO de SCRUM-95. */
export function adaptarReporte(datos: unknown): Reporte | null {
  if (!datos || typeof datos !== "object" || Array.isArray(datos)) return null;
  const valor = datos as Record<string, unknown>;
  if (!Number.isSafeInteger(valor.id_reporte) || Number(valor.id_reporte) <= 0 ||
    typeof valor.categoria !== "string" || !valor.categoria.trim() || Array.from(valor.categoria).length > 80 ||
    !(valor.tipo === "Usuario" || valor.tipo === "Publicacion") ||
    !ESTADOS_REPORTE.includes(valor.estado as EstadoReporte) ||
    typeof valor.descripcion !== "string" || !valor.descripcion.trim() || Array.from(valor.descripcion).length > 1000) return null;
  return { id: Number(valor.id_reporte), categoria: valor.categoria, tipo: valor.tipo,
    estado: valor.estado as EstadoReporte, descripcion: valor.descripcion };
}

export async function enviarReporte(
  objetivo: ObjetivoReporte, categoria: string, descripcion: string, identidad: string, claveIdempotencia: string,
): Promise<Resultado<Reporte>> {
  const cuerpo = prepararReporte(objetivo, categoria, descripcion);
  if (!cuerpo) return fallo("peticion_invalida", "Elige una categoría y escribe entre 1 y 1.000 caracteres.");
  // SCRUM-95 usa estos nombres para el objetivo en el transporte.
  const campo = objetivo.tipo === "usuario" ? "id_usuario_reportado" : "id_publicacion_reportada";
  const respuesta = await solicitarJson("/api/reportes", { metodo: "POST", cuerpo: {
    [campo]: objetivo.id, categoria: cuerpo.categoria, descripcion: cuerpo.descripcion,
  }, identidadEsperada: identidad, claveIdempotencia });
  if (!respuesta.exito) return respuesta;
  const reporte = adaptarReporte(respuesta.datos);
  const dto = respuesta.datos as Record<string, unknown> | null;
  return respuesta.estadoHttp === 201 && reporte && dto?.[campo] === objetivo.id &&
    reporte.tipo === (objetivo.tipo === "usuario" ? "Usuario" : "Publicacion") &&
    reporte.categoria === cuerpo.categoria && reporte.descripcion === cuerpo.descripcion
    ? { exito: true, datos: reporte } : fallo("respuesta_invalida", "No pudimos confirmar el reporte. Revisa Mis reportes antes de volver a enviarlo.");
}

export async function consultarMisReportes(
  identidad: string, estado: EstadoReporte | "" = "", cursor: string | null = null,
  tipo: TipoReporte | "" = "",
): Promise<Resultado<PaginaReportes>> {
  const parametros = ["limite=20"];
  if (estado) parametros.push("estado=" + encodeURIComponent(estado));
  if (tipo) parametros.push("tipo_objetivo=" + encodeURIComponent(tipo));
  if (cursor) parametros.push("cursor=" + encodeURIComponent(cursor));
  const respuesta = await solicitarJson("/api/reportes/mios?" + parametros.join("&"), { identidadEsperada: identidad });
  if (!respuesta.exito) return respuesta;
  const valor = respuesta.datos as Record<string, unknown> | null;
  if (!valor || !Array.isArray(valor.items) ||
    !(valor.siguiente_cursor === null || typeof valor.siguiente_cursor === "string" && valor.siguiente_cursor.length > 0)) {
    return fallo("respuesta_invalida", "El servicio devolvió una lista de reportes que no pudimos interpretar.");
  }
  const items = valor.items.map(adaptarReporte);
  if (items.some(item => item === null)) return fallo("respuesta_invalida", "El servicio devolvió un reporte que no pudimos interpretar.");
  const visibles = (items as Reporte[]).filter(item => (!estado || item.estado === estado) && (!tipo || item.tipo === tipo));
  return { exito: true, datos: { items: visibles, siguienteCursor: valor.siguiente_cursor as string | null } };
}
