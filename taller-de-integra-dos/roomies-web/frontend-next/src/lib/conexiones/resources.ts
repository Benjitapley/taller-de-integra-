import "server-only";
import { profilePhoto, storedPhoto } from "../perfil/server";
import { authConfig, authReply, limitedJson, readToken, sessionCookie, type WebAuthConfig, type Transport } from "../auth/gateway";

export async function contactResource(request: Request, id: string, kind: "mensajes" | "perfil", config: WebAuthConfig | null = authConfig(), transport: Transport = fetch) {
  if (!config) return authReply(503, { detail: "Servicio no disponible." });
  const token = readToken(request.headers.get("cookie"), config);
  if (!token) return authReply(401, { detail: "Inicia sesión nuevamente." });
  if (!/^[1-9]\d{0,9}$/.test(id)) return authReply(422, { detail: "Identificador inválido." });
  const query = new URL(request.url).searchParams;
  const sending = request.method === "POST" && kind === "mensajes";
  if (request.method !== "GET" && !sending) return authReply(405, { detail: "Método no permitido." });
  if ([...query.keys()].some(key => kind !== "mensajes" || key !== "antes" || query.getAll(key).length !== 1) || (query.has("antes") && !/^[1-9]\d{0,15}$/.test(query.get("antes")!))) return authReply(422, { detail: "Consulta inválida." });
  let body;
  if (sending) {
    if (request.headers.get("origin") !== config.origin || request.headers.get("x-haycupo-csrf") !== "1") return authReply(403, { detail: "Origen no permitido." });
    try {
      const data = await limitedJson(request);
      if (query.size || Object.keys(data).length !== 2 || typeof data.contenido !== "string" || !data.contenido.trim() || data.contenido.length > 2000 || data.contenido.includes("\0") || typeof data.id_cliente !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(data.id_cliente)) throw new Error();
      body = { contenido: data.contenido.trim(), id_cliente: data.id_cliente };
    } catch { return authReply(422, { detail: "Escribe un mensaje de hasta 2000 caracteres." }); }
  }
  try {
    const path = kind === "perfil" ? `/conexiones/usuarios/${id}` : `/conexiones/${id}/mensajes${query.size ? `?${query}` : ""}`;
    const response = await transport(config.backend + path, { method: request.method, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (response.status === 401) return authReply(401, { detail: "Inicia sesión nuevamente." }, { "Set-Cookie": sessionCookie(config) });
    if (kind === "mensajes" && response.status === 404) return authReply(503, { detail: "El servicio de chat no está disponible temporalmente. Inténtalo nuevamente." });
    if (kind === "mensajes" && response.status === 403) return authReply(403, { detail: "Esta conversación requiere contactos aceptados." });
    if ([403,404,409,422].includes(response.status)) return authReply(response.status, { detail: "La conversación o el perfil no está disponible para esta operación." });
    if (!response.ok) throw new Error();
    const data = await response.json();
    if (kind === "perfil") {
      if (data.id_usuario_PK !== Number(id) || typeof data.nombre !== "string") throw new Error();
      return authReply(200, { ...Object.fromEntries(["id_usuario_PK","nombre","edad","ocupacion","sobre_mi","breve_descripcion","genero","id_region_interes","id_comuna_interes"].map(key => [key,data[key] ?? null])),
        foto_perfil: storedPhoto(data.foto_perfil, config) ?? profilePhoto(data.foto_perfil) });
    }
    const message = (row: Record<string, unknown>) => {
      if (row.id_conexion !== Number(id) || !Number.isSafeInteger(row.id_mensaje) || Number(row.id_mensaje)<1 || !Number.isSafeInteger(row.id_emisor) || typeof row.nombre_emisor !== "string" || typeof row.contenido !== "string" || row.contenido.length > 2000 || typeof row.fecha !== "string" || !Number.isFinite(Date.parse(row.fecha))) throw new Error();
      return Object.fromEntries(["id_mensaje","id_conexion","id_emisor","nombre_emisor","contenido","fecha"].map(key => [key,row[key]]));
    };
    if (sending) return authReply(201, message(data));
    if (!Array.isArray(data.items) || data.items.length > 50 || !(data.antes === null || Number.isSafeInteger(data.antes) && data.antes > 0)) throw new Error();
    return authReply(200, { items: data.items.map(message), antes: data.antes });
  } catch { return authReply(503, { detail: "No se pudo confirmar la operación. Reintenta sin cambiar el mensaje." }); }
}
