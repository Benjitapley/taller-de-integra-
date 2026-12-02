import "server-only";
import { authConfig, authReply, limitedJson, readToken, sessionCookie, type Transport, type WebAuthConfig } from "../auth/gateway";
import { publicReport, reportsEnabled } from "../reportes";
import { type AdminReport, type ReviewEntry, type ReportContext, statusLabels, typeLabels, transitions } from "../../features/admin/reportes";

const validId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const validCursor = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_.-]{1,512}$/.test(value);
const validStatus = (value: unknown): value is keyof typeof statusLabels => typeof value === "string" && Object.hasOwn(statusLabels, value);
const validNote = (value: unknown): value is string => typeof value === "string" && Array.from(value.trim()).length <= 1000 && !value.includes("\0");
const invalid = () => authReply(422, { detail: "Revisa los filtros o los datos de la revisión." });
const unavailable = () => authReply(503, { detail: "No se pudo confirmar la operación. Actualiza el reporte antes de volver a intentarlo." });

function adminReport(value: unknown): AdminReport {
  const report = publicReport(value);
  const { id_denunciante } = value as Record<string, unknown>;
  if (!validId(id_denunciante)) throw new Error();
  const source = value as Record<string, unknown>;
  return { ...report, id_denunciante, ...optionalNames(source, ["nombre_denunciante", "nombre_objetivo"]) };
}

function reviewEntry(value: unknown): ReviewEntry {
  if (!value || typeof value !== "object") throw new Error();
  const { id_actuacion, id_administrador, estado_anterior, estado_nuevo, fecha, nota_interna } = value as Record<string, unknown>;
  if (!validId(id_actuacion) || !validId(id_administrador) || !validStatus(estado_anterior) || !validStatus(estado_nuevo) ||
      typeof fecha !== "string" || !Number.isFinite(Date.parse(fecha)) || !transitions[estado_anterior].includes(estado_nuevo) || (nota_interna !== null && (!validNote(nota_interna) || !nota_interna.trim()))) throw new Error();
  return { id_actuacion, id_administrador, estado_anterior, estado_nuevo, fecha, nota_interna, ...optionalNames(value as Record<string, unknown>, ["nombre_administrador"]) };
}

export async function handleAdminReports(
  request: Request, id?: string, config: WebAuthConfig | null = authConfig(), transport: Transport = fetch,
) {
  if (!config || !reportsEnabled(config)) return authReply(404, { detail: "Reportes no está habilitado." });
  const token = readToken(request.headers.get("cookie"), config);
  const expired = () => authReply(401, { detail: "Tu sesión ha expirado. Vuelve a iniciar sesión." }, { "Set-Cookie": sessionCookie(config) });
  if (!token) return expired();

  const summary = id === "resumen";
  const change = request.method === "PATCH";
  if (summary && request.method !== "GET") return authReply(405, { detail: "Método no permitido." });
  if (request.method !== "GET" && (!change || id === undefined)) return authReply(405, { detail: "Método no permitido." }, { Allow: id === undefined ? "GET" : "GET, PATCH" });
  const query = new URL(request.url).searchParams;
  if (id !== undefined && !summary && (!/^[1-9][0-9]*$/.test(id) || !validId(Number(id)))) return invalid();
  if (id !== undefined && query.size) return invalid();
  const path = id === undefined ? "/api/admin/reportes" : `/api/admin/reportes/${id}`;
  let body: string | undefined;
  let requestedStatus: string | undefined;
  if (change) {
    if (request.headers.get("origin") !== config.origin || request.headers.get("x-haycupo-csrf") !== "1" ||
        (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) {
      return authReply(403, { detail: "Origen de solicitud no permitido." });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return invalid();
    try {
      const data = await limitedJson(request);
      const { estado, nota_interna } = data;
      if (Object.keys(data).some(key => key !== "estado" && key !== "nota_interna") ||
          !validStatus(estado) || (nota_interna != null && !validNote(nota_interna)) || (["Resuelto", "Descartado"].includes(estado) && (typeof nota_interna !== "string" || !nota_interna.trim()))) return invalid();
      requestedStatus = estado;
      body = JSON.stringify({ estado, nota_interna: nota_interna?.trim() || null });
    } catch { return invalid(); }
  } else if (id === undefined) {
    if ([...query.keys()].some(key => !["estado", "tipo", "cursor", "categoria", "consulta", "orden"].includes(key) || query.getAll(key).length !== 1)) return invalid();
    for (const [key, max] of [["categoria", 80], ["consulta", 200]] as const) {
      const value = query.get(key);
      if (value !== null && (!value.trim() || Array.from(value).length > max || value.includes("\0"))) return invalid();
    }
    if (query.has("orden") && !["antiguos", "recientes"].includes(query.get("orden")!)) return invalid();
    const estado = query.get("estado"), tipo = query.get("tipo"), cursor = query.get("cursor");
    if ((estado !== null && !validStatus(estado)) || (tipo !== null && !Object.hasOwn(typeLabels, tipo)) ||
        (cursor !== null && !validCursor(cursor))) return invalid();
  }

  try {
    const response = await transport(config.backend + path + (query.size ? "?" + query : ""), {
      method: request.method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(change ? { "Content-Type": "application/json" } : {}) },
      body,
    });
    if (response.status === 401) return expired();
    if (response.status === 403) return authReply(403, { detail: "Tu cuenta no tiene acceso administrativo." });
    if (response.status === 404) return authReply(404, { detail: "Reporte no encontrado." });
    if (response.status === 409) return authReply(409, { detail: "La transición no está permitida. Actualiza el reporte y revisa su estado." });
    if (response.status === 422) return invalid();
    if (!response.ok) return unavailable();
    const data = await response.json();
    if (summary) {
      if (!data.estados || Object.keys(data.estados).length !== 4 || Object.keys(statusLabels).some(key => !Number.isSafeInteger(data.estados[key]) || data.estados[key] < 0) || !Array.isArray(data.pendientes_antiguos) || data.pendientes_antiguos.length > 5) return unavailable();
      return authReply(200, { estados: Object.fromEntries(Object.keys(statusLabels).map(key => [key, data.estados[key]])), pendientes_antiguos: data.pendientes_antiguos.map(adminReport) });
    }
    if (id !== undefined) {
      const report = adminReport(data);
      if (report.id_reporte !== Number(id) || !Array.isArray(data.historial)) return unavailable();
      const historial = data.historial.map(reviewEntry);
      if (new Set(historial.map((entry: ReviewEntry) => entry.id_actuacion)).size !== historial.length ||
          (change && (report.estado !== requestedStatus || !historial.length || historial.at(-1)?.estado_nuevo !== requestedStatus))) return unavailable();
      return authReply(200, { ...report, historial, ...(data.contexto ? { contexto: reportContext(data.contexto, report) } : {}) });
    }
    if (!Array.isArray(data?.items) || data.items.length > 20 ||
        (data.siguiente_cursor !== null && !validCursor(data.siguiente_cursor))) return unavailable();
    const items = data.items.map(adminReport);
    if (new Set(items.map((item: AdminReport) => item.id_reporte)).size !== items.length) return unavailable();
    return authReply(200, { items, siguiente_cursor: data.siguiente_cursor });
  } catch { return unavailable(); }
}

function optionalNames(source: Record<string, unknown>, keys: string[]) {
  const output: Record<string, string> = {};
  for (const key of keys) {
    const value = source[key];
    if (value == null) continue;
    if (typeof value !== "string" || value.length > 300 || value.includes("\0")) throw new Error();
    output[key] = value;
  }
  return output;
}
function reportContext(value: unknown, report: AdminReport): ReportContext {
  if (!value || typeof value !== "object") throw new Error();
  const source = value as Record<string, unknown>;
  if (source.disponible === false) return { disponible: false };
  if (source.disponible !== true) throw new Error();
  if (report.tipo === "Publicacion") {
    const p = source.publicacion as Record<string, unknown>;
    if (!p || p.id_publicacion !== report.id_publicacion_reportada || !validId(p.id_propietario) || typeof p.oculta !== "boolean" || !Number.isSafeInteger(p.precio) || (p.precio as number) < 0 || !Array.isArray(p.historial) || p.historial.length > 50) throw new Error();
    for (const key of ["titulo", "descripcion", "ubicacion", "estado"]) if (typeof p[key] !== "string") throw new Error();
    const historial = p.historial.map((raw: Record<string, unknown>) => {
      if (!validId(raw.id_actuacion) || !validId(raw.id_administrador) || (raw.id_reporte !== null && !validId(raw.id_reporte)) || typeof raw.oculta_anterior !== "boolean" || typeof raw.oculta_nueva !== "boolean" || raw.oculta_anterior === raw.oculta_nueva || !validNote(raw.motivo) || !raw.motivo.trim() || typeof raw.fecha !== "string" || !Number.isFinite(Date.parse(raw.fecha))) throw new Error();
      return { id_actuacion: raw.id_actuacion, id_administrador: raw.id_administrador, id_reporte: raw.id_reporte as number | null, oculta_anterior: raw.oculta_anterior, oculta_nueva: raw.oculta_nueva, motivo: raw.motivo, fecha: raw.fecha, ...optionalNames(raw, ["nombre_administrador"]) };
    });
    return { disponible: true, publicacion: { id_publicacion: p.id_publicacion as number, titulo: p.titulo as string, descripcion: p.descripcion as string, ubicacion: p.ubicacion as string, estado: p.estado as string, precio: p.precio as number, id_propietario: p.id_propietario, oculta: p.oculta, historial, ...optionalNames(p, ["nombre_propietario"]) } };
  }
  const p = source.persona as Record<string, unknown>;
  if (!p || p.id_usuario_PK !== report.id_usuario_reportado || typeof p.nombre !== "string") throw new Error();
  const persona: NonNullable<ReportContext["persona"]> = { id_usuario_PK: p.id_usuario_PK as number, nombre: p.nombre };
  for (const key of ["ciudad", "ocupacion", "sobre_mi"] as const) if (typeof p[key] === "string") persona[key] = p[key];
  return { disponible: true, persona };
}
