import "server-only";
import { authConfig, authReply, limitedJson, readToken, sessionCookie, type WebAuthConfig, type Transport } from "../auth/gateway";
import { reportsEnabled } from "../reportes";

export async function handlePublicationModeration(request: Request, id: string, config: WebAuthConfig | null = authConfig(), transport: Transport = fetch) {
  if (!config || !reportsEnabled(config)) return authReply(404, { detail: "Moderación no habilitada." });
  const expired = () => authReply(401, { detail: "Inicia sesión nuevamente." }, { "Set-Cookie": sessionCookie(config) });
  const token = readToken(request.headers.get("cookie"), config);
  if (!token) return expired();
  if (request.method !== "PATCH") return authReply(405, { detail: "Método no permitido." }, { Allow: "PATCH" });
  if (request.headers.get("origin") !== config.origin || request.headers.get("x-haycupo-csrf") !== "1" || (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin")) return authReply(403, { detail: "Origen no permitido." });
  const invalid = () => authReply(422, { detail: "Indica un motivo de hasta 1000 caracteres y una publicación válida." });
  const operation = request.headers.get("idempotency-key");
  if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id)) || new URL(request.url).search || !operation || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(operation) || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return invalid();
  let body;
  try {
    const data = await limitedJson(request);
    if (Object.keys(data).some(key => !["oculta", "oculta_esperada", "motivo", "id_reporte"].includes(key)) || typeof data.oculta !== "boolean" || typeof data.oculta_esperada !== "boolean" || data.oculta === data.oculta_esperada || typeof data.motivo !== "string" || !data.motivo.trim() || Array.from(data.motivo.trim()).length > 1000 || data.motivo.includes("\0") || !Number.isSafeInteger(data.id_reporte) || (data.id_reporte as number) < 1) return invalid();
    body = { oculta: data.oculta, oculta_esperada: data.oculta_esperada, motivo: data.motivo.trim(), id_reporte: data.id_reporte };
  } catch { return invalid(); }
  try {
    const response = await transport(`${config.backend}/api/admin/publicaciones/${id}/moderacion`, { method: "PATCH", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "Idempotency-Key": operation }, body: JSON.stringify(body) });
    if (response.status === 401) return expired();
    if ([403, 404, 409, 422].includes(response.status)) return authReply(response.status, { detail: response.status === 403 ? "Tu cuenta no tiene acceso administrativo." : response.status === 409 ? "La visibilidad cambió o el envío ya corresponde a otra medida. Actualiza el reporte." : "No se pudo aplicar la medida. Revisa la publicación y el motivo." });
    if (!response.ok) throw new Error();
    const value = await response.json();
    if (value.id_publicacion !== Number(id) || value.oculta !== body.oculta || !Number.isSafeInteger(value.id_actuacion) || value.id_actuacion < 1) throw new Error();
    return authReply(200, { id_publicacion: value.id_publicacion, id_actuacion: value.id_actuacion, oculta: value.oculta });
  } catch { return authReply(503, { detail: "No se pudo confirmar la medida. Actualiza el reporte y revisa la bitácora antes de reintentar." }); }
}
