import "server-only";
import { authConfig, authReply, limitedJson, readToken, type WebAuthConfig, type Transport } from "../auth/gateway";
export async function changeResponsible(request:Request,id:string,config:WebAuthConfig|null=authConfig(),transport:Transport=fetch) {
  if (!config) return authReply(503,{detail:"Servicio no disponible."});
  const token=readToken(request.headers.get("cookie"),config);
  if (!token) return authReply(401,{detail:"Inicia sesión nuevamente."});
  if (request.method!=="PATCH") return authReply(405,{detail:"Método no permitido."});
  if (request.headers.get("origin")!==config.origin || request.headers.get("x-haycupo-csrf")!=="1") return authReply(403,{detail:"Origen no permitido."});
  let body;
  try {body=await limitedJson(request);if (!/^[1-9]\d{0,9}$/.test(id)||Object.keys(body).length!==1||!Number.isSafeInteger(body.id_usuario)||Number(body.id_usuario)<1) throw new Error();}
  catch {return authReply(422,{detail:"Selecciona un residente activo."});}
  try {
    const response=await transport(`${config.backend}/api/arriendos/${id}/responsable`,{method:"PATCH",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10_000)});
    if ([401,403,404,422].includes(response.status)) return authReply(response.status,{detail:"Solo el dueño puede elegir a un residente activo como responsable."});
    if (!response.ok) throw new Error();
    const result=await response.json();if(result.id_arriendo!==Number(id)||result.id_responsable!==body.id_usuario) throw new Error();
    return authReply(200,{id_arriendo:result.id_arriendo,id_responsable:result.id_responsable});
  } catch {return authReply(503,{detail:"No se pudo confirmar el cambio. Actualiza los integrantes."});}
}
