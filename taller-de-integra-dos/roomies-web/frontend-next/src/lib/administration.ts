import "server-only";
import { authConfig, authReply, limitedJson, readToken, sessionCookie, type Transport, type WebAuthConfig } from "./auth/gateway";
import type { AdministrationMessage, AdministrationPage } from "../features/administracion/contracts";
const id = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const cursor = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_.-]{1,512}$/.test(value);

export async function handleAdministration(request: Request, read = false, config: WebAuthConfig | null = authConfig(), transport: Transport = fetch) {
  const unavailable = () => authReply(503, { detail: "No se pudieron actualizar los avisos de Administración. Intenta nuevamente." });
  if (!config) return unavailable();
  const token = readToken(request.headers.get("cookie"), config);
  const expired = () => authReply(401, { detail: "Inicia sesión nuevamente." }, { "Set-Cookie": sessionCookie(config) });
  if (!token) return expired();
  const method = read ? "PATCH" : "GET";
  if (request.method !== method) return authReply(405, { detail: "Este canal solo recibe avisos del sistema." }, { Allow: method });
  const invalid = () => authReply(422, { detail: "Solicitud de avisos inválida." });
  const query = new URL(request.url).searchParams;
  let body: string | undefined, identifiers: number[] = [];
  if (read) {
    if (request.headers.get("origin") !== config.origin || request.headers.get("x-haycupo-csrf") !== "1" || (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) return authReply(403, { detail: "Origen no permitido." });
    if (query.size || request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return invalid();
    try {
      const data = await limitedJson(request);
      if (Object.keys(data).length !== 1 || !Array.isArray(data.ids) || data.ids.length < 1 || data.ids.length > 50 || !data.ids.every(id) || new Set(data.ids).size !== data.ids.length) return invalid();
      identifiers = data.ids; body = JSON.stringify({ ids: identifiers });
    } catch { return invalid(); }
  } else {
    if ([...query.keys()].some(key => !["cursor", "limite"].includes(key) || query.getAll(key).length !== 1) || (query.has("cursor") && !cursor(query.get("cursor"))) || (query.has("limite") && !/^(?:[1-9]|[1-4][0-9]|50)$/.test(query.get("limite")!))) return invalid();
  }
  try {
    const path = read ? "/api/administracion/avisos/lectura" : "/api/administracion/avisos";
    const response = await transport(config.backend + path + (query.size ? "?" + query : ""), { method, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(read ? { "Content-Type": "application/json" } : {}) }, body });
    if (response.status === 401) return expired();
    if ([403, 404].includes(response.status)) return authReply(response.status, { detail: "Estos avisos no están disponibles para tu cuenta." });
    if (response.status === 422) return invalid();
    if (!response.ok) return unavailable();
    const data = await response.json();
    if (read) {
      if (!Array.isArray(data.leidos) || data.leidos.length !== identifiers.length || data.leidos.some((value: unknown, index: number) => value !== identifiers[index])) return unavailable();
      return authReply(200, { leidos: identifiers });
    }
    if (!Array.isArray(data.items) || data.items.length > Number(query.get("limite") ?? 30) || (data.siguiente_cursor !== null && !cursor(data.siguiente_cursor)) || !Number.isSafeInteger(data.no_leidos) || data.no_leidos < 0) return unavailable();
    const items: AdministrationMessage[] = data.items.map((row: Record<string, unknown>) => {
      if (!row || !id(row.id_mensaje) || !id(row.id_reporte) || !["Resuelto", "Descartado"].includes(row.resultado as string) || typeof row.texto !== "string" || !row.texto.trim() || row.texto.length > 1000 || typeof row.fecha !== "string" || !Number.isFinite(Date.parse(row.fecha)) || typeof row.leido !== "boolean") throw new Error();
      return { id_mensaje: row.id_mensaje, id_reporte: row.id_reporte, resultado: row.resultado as AdministrationMessage["resultado"], texto: row.texto, fecha: row.fecha, leido: row.leido };
    });
    if (new Set(items.map(item => item.id_mensaje)).size !== items.length) return unavailable();
    const page: AdministrationPage = { items, siguiente_cursor: data.siguiente_cursor, no_leidos: data.no_leidos };
    return authReply(200, page);
  } catch { return unavailable(); }
}
