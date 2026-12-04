// M4S3-D05 - verificador de contrato de la convivencia (arriendo, chat, tareas) para dos integrantes, el dueño
// del aviso (no residente), un admin y, opcionalmente, una persona retirada.
//
// Recibe un `enviar` por persona con la forma de solicitarJson de la app y devuelve una tabla
// caso / esperado / obtenido. NO "arregla" ni simula nada: cada diferencia con el contrato v2 queda registrada.
// El CLI (verificar-contrato.mjs) lo corre contra la API real; las pruebas lo corren contra el servidor simulado.

const ESTADO = (r) => (r.exito ? r.estadoHttp : r.estadoHttp ?? r.codigo);

/**
 * @param {{ enviarDe: Record<string, Function>, app: object, mutaciones?: boolean }} opciones
 *  app: { consultarMiArriendo, listarMensajes, listarTareas } (los adaptadores reales de la app)
 *  mutaciones: si es true crea una tarea y un mensaje de prueba (deja datos en el arriendo verificado)
 */
export async function verificarContrato({ enviarDe, app, mutaciones = false }) {
  const filas = [];
  const registrar = (caso, esperado, obtenido, nota = "") =>
    filas.push({ caso, esperado: String(esperado), obtenido: String(obtenido), ok: String(esperado) === String(obtenido), nota });

  const personas = Object.keys(enviarDe);
  const ANA = enviarDe.ANA, BETO = enviarDe.BETO;

  // --- descubrir ids desde Mi arriendo de un integrante (no se inventan) -----------------------------------
  const mioAna = await ANA("/api/arriendos/mio");
  const idArriendo = mioAna.exito ? mioAna.datos?.id_arriendo : undefined;
  if (!Number.isInteger(idArriendo)) {
    registrar("ANA: GET /api/arriendos/mio devuelve id_arriendo", "entero", mioAna.exito ? JSON.stringify(mioAna.datos) : ESTADO(mioAna), "Sin esto no se puede seguir");
    return { filas, diferencias: filas.filter((f) => !f.ok) };
  }
  const convs = await ANA("/api/conversaciones");
  const idConversacion = convs.exito ? convs.datos?.items?.[0]?.id_conversacion : undefined;

  // --- matriz de permisos por persona (contrato 6.1-6.4 y 1.4: sin acceso = 403, no 404) -------------------
  const matriz = {
    //            mio  arriendo integrantes conversaciones mensajes tareas
    ANA:       [200, 200, 200, 200, 200, 200],
    BETO:      [200, 200, 200, 200, 200, 200],
    DUENO:     [404, 200, 200, 403, 403, 403], // ve arriendo e integrantes; NO chat ni tareas (BR-25, BR-74)
    ADMIN:     [404, 403, 403, 403, 403, 403], // el rol admin no da acceso a datos del arriendo
    RETIRADO:  [404, 403, 403, 403, 403, 403], // pierde chat (historial incluido) y tareas
  };
  const rutas = [
    ["GET /api/arriendos/mio", () => "/api/arriendos/mio"],
    ["GET /api/arriendos/{id}", () => `/api/arriendos/${idArriendo}`],
    ["GET /api/arriendos/{id}/integrantes", () => `/api/arriendos/${idArriendo}/integrantes?activos=true`],
    ["GET /api/conversaciones", () => "/api/conversaciones"],
    ["GET /api/conversaciones/{id}/mensajes", () => `/api/conversaciones/${idConversacion ?? 0}/mensajes?limite=20`],
    ["GET /api/arriendos/{id}/tareas", () => `/api/arriendos/${idArriendo}/tareas?limite=20`],
  ];
  for (const persona of personas) {
    const esperados = matriz[persona];
    if (!esperados) continue;
    for (let i = 0; i < rutas.length; i += 1) {
      const r = await enviarDe[persona](rutas[i][1]());
      registrar(`${persona}: ${rutas[i][0]}`, esperados[i], ESTADO(r));
    }
  }

  // --- forma de las respuestas con los ADAPTADORES REALES de la app -----------------------------------------
  const mi = await app.consultarMiArriendo(ANA);
  registrar("ANA: la app interpreta Mi arriendo (arriendo + integrantes)", "ok", mi.exito ? "ok" : `${mi.codigo ?? "error"}`, mi.exito ? "" : mi.error);
  if (idConversacion !== undefined) {
    const msgs = await app.listarMensajes(String(idConversacion), { miIdUsuario: null, limite: 20 }, ANA);
    registrar("ANA: la app interpreta GET mensajes", "ok", msgs.exito ? "ok" : `${msgs.codigo}`, msgs.exito ? "" : msgs.error);
  } else {
    registrar("ANA: GET /api/conversaciones devuelve la conversacion del arriendo", "id_conversacion", "sin items");
  }
  const lista = await app.listarTareas(idArriendo, {}, ANA);
  registrar("ANA: la app interpreta GET tareas", "ok", lista.exito ? "ok" : `${lista.codigo}`, lista.exito ? "" : lista.error);

  // --- mutaciones (solo con permiso explicito: dejan una tarea y un mensaje de prueba) ----------------------
  if (mutaciones && BETO && enviarDe.DUENO) {
    const idBeto = (await BETO("/api/usuarios/me")).datos?.id_usuario;
    const creada = await ANA(`/api/arriendos/${idArriendo}/tareas`, { metodo: "POST", cuerpo: { titulo: "[verificacion] tarea de prueba", id_asignado: idBeto } });
    registrar("ANA: POST tarea asignada a BETO", "201", ESTADO(creada));
    const idTarea = creada.exito ? creada.datos?.id_tarea : undefined;
    if (Number.isInteger(idTarea)) {
      registrar("ANA (no asignada): PATCH estado Completada", 403, ESTADO(await ANA(`/api/tareas/${idTarea}/estado`, { metodo: "PATCH", cuerpo: { estado: "Completada" } })));
      registrar("PATCH general con un campo que no es id_asignado", 422, ESTADO(await ANA(`/api/tareas/${idTarea}`, { metodo: "PATCH", cuerpo: { titulo: "otro" } })));
      registrar("DUENO: PATCH tarea ajena (no residente)", 403, ESTADO(await enviarDe.DUENO(`/api/tareas/${idTarea}`, { metodo: "PATCH", cuerpo: { id_asignado: idBeto } })));
      const hecha = await BETO(`/api/tareas/${idTarea}/estado`, { metodo: "PATCH", cuerpo: { estado: "Completada" } });
      registrar("BETO (asignado): PATCH estado Completada", 200, ESTADO(hecha));
      registrar("BETO: reabrir (estado Pendiente) no existe", 422, ESTADO(await BETO(`/api/tareas/${idTarea}/estado`, { metodo: "PATCH", cuerpo: { estado: "Pendiente" } })));
    }
    registrar("DUENO: POST tarea (no residente)", 403, ESTADO(await enviarDe.DUENO(`/api/arriendos/${idArriendo}/tareas`, { metodo: "POST", cuerpo: { titulo: "x" } })));
    if (idConversacion !== undefined) {
      const ruta = `/api/conversaciones/${idConversacion}/mensajes`;
      const idCliente = "00000000-0000-4000-8000-00000000ff01";
      const cuerpo = { contenido: "[verificacion] mensaje de prueba", id_cliente: idCliente };
      const a = await ANA(ruta, { metodo: "POST", cuerpo });
      registrar("ANA: POST mensaje", "201", ESTADO(a));
      const b = await ANA(ruta, { metodo: "POST", cuerpo });
      registrar("ANA: reintento con el mismo id_cliente devuelve el MISMO id_mensaje", "mismo", a.exito && b.exito && a.datos?.id_mensaje === b.datos?.id_mensaje ? "mismo" : `distinto o error (${ESTADO(b)})`);
      registrar("ANA: mismo id_cliente con otro contenido", 409, ESTADO(await ANA(ruta, { metodo: "POST", cuerpo: { ...cuerpo, contenido: "otro texto" } })));
      registrar("DUENO: POST mensaje (no residente)", 403, ESTADO(await enviarDe.DUENO(ruta, { metodo: "POST", cuerpo: { contenido: "x", id_cliente: "00000000-0000-4000-8000-00000000ff02" } })));
    }
  }

  return { filas, diferencias: filas.filter((f) => !f.ok) };
}

/** Tabla en Markdown lista para pegar en docs/qa/convivencia.md. */
export function tablaMarkdown(resultado) {
  const lineas = ["| Caso | Esperado (contrato) | Obtenido | Resultado | Nota |", "| --- | --- | --- | --- | --- |"];
  for (const f of resultado.filas) lineas.push(`| ${f.caso} | ${f.esperado} | ${f.obtenido} | ${f.ok ? "✅" : "❌ DIFERENCIA"} | ${f.nota ?? ""} |`);
  return lineas.join("\n");
}
