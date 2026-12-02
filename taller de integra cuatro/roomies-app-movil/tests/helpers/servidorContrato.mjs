// M4S3-D05 - servidor EN MEMORIA que aplica las reglas del Contrato de microservicios Sprint 3 v2 (cap. 6) y
// la decision D04 de TI2 para varios usuarios a la vez. Sirve para comprobar que los adaptadores y los
// controladores de la app movil se comportan bien con dos integrantes, el dueño del aviso (no residente), un
// admin no integrante y una persona retirada.
//
// IMPORTANTE: es una SIMULACION del contrato, escrita por TI4. NO es evidencia de que la API de TI2 cumpla el
// contrato ni de que el celular funcione: esa evidencia sale de scripts/verificar-contrato.mjs y del recorrido
// fisico (docs/qa/convivencia.md). Si la API real se comporta distinto, se corrige AQUI y en la app.

export const USUARIOS = {
  ANA: { id: 11, nombre: "Ana Soto", rol: "usuario" },
  BETO: { id: 12, nombre: "Beto Díaz", rol: "usuario" },
  CARO: { id: 13, nombre: "Caro Rojas", rol: "usuario" },
  DUENO: { id: 20, nombre: "Dueño Aviso", rol: "usuario" },
  ADMIN: { id: 30, nombre: "Admin", rol: "admin" },
};

const ID_ARRIENDO = 7;
const ID_CONVERSACION = 15;

export function crearServidorContrato() {
  let reloj = Date.parse("2026-11-24T10:00:00Z");
  const ahora = () => new Date((reloj += 60_000)).toISOString().replace(/\.\d{3}Z$/, "Z");
  const miembros = []; // { id, ingreso (ISO), salida (ISO|null), responsable }
  const mensajes = [];
  const tareas = [];
  let siguienteMensaje = 481;
  let siguienteTarea = 1;
  let finalizado = false;
  const registro = []; // actor y fecha de cada mutacion (NFR-13)

  const activo = (id) => miembros.find((m) => m.id === id && m.salida === null) ?? null;
  const nombreDe = (id) => Object.values(USUARIOS).find((u) => u.id === id)?.nombre ?? `Usuario ${id}`;
  const ok = (datos, estadoHttp = 200) => ({ exito: true, datos, estadoHttp });
  const mal = (estadoHttp, codigo = "http") => ({
    exito: false,
    codigo: estadoHttp === 403 ? "sin_permiso" : estadoHttp === 401 ? "no_autorizado" : codigo,
    error: `HTTP ${estadoHttp}`,
    estadoHttp,
    // contrato 1.4: el cuerpo de error trae `codigo` (slug estable); el cliente lo expone como codigoServicio
    codigoServicio: { 403: "sin_permiso", 404: "no_encontrado", 409: "estado_invalido", 422: "validacion" }[estadoHttp],
  });

  function incorporar(usuario) {
    if (miembros.some((m) => m.id === usuario.id)) throw new Error("no-reingreso: ya fue integrante");
    const responsable = miembros.length === 0; // el primero aceptado
    miembros.push({ id: usuario.id, ingreso: ahora(), salida: null, responsable });
  }

  /** Retiro por el dueño del aviso (contrato 6.2). Cualquier otro actor, incluido el admin, recibe 403. */
  function expulsar(actor, idUsuario, { motivo = "Incumplimiento", confirmo = true } = {}) {
    if (actor.id !== USUARIOS.DUENO.id) return mal(403);
    if (!motivo || confirmo !== true) return mal(422);
    const miembro = activo(idUsuario);
    if (!miembro) return ok({ retirado: false }); // repetir el retiro es inocuo
    miembro.salida = ahora();
    registro.push({ actor: actor.id, accion: "expulsion", objetivo: idUsuario });
    // desasigna las tareas Pendiente; las completadas no cambian (FR-149)
    for (const t of tareas) if (t.id_asignado === idUsuario && t.estado === "Pendiente") t.id_asignado = null;
    if (!miembros.some((m) => m.salida === null)) finalizado = true; // ultimo integrante: finaliza el arriendo
    return ok({ retirado: true });
  }

  function pagina(items, limite, extraerCursor, hayMas) {
    return { items, siguiente_cursor: hayMas ? extraerCursor(items[items.length - 1]) : null };
  }

  /** `enviar` con la forma de solicitarJson para un usuario concreto (o null = sin sesion). */
  function cliente(usuario) {
    return async function enviar(ruta, opciones = {}) {
      const metodo = opciones.metodo ?? "GET";
      const cuerpo = opciones.cuerpo;
      const url = new URL(ruta, "http://contrato.invalid");
      const p = url.pathname;
      const q = url.searchParams;
      if (!usuario) return mal(401);
      const yo = activo(usuario.id);
      const esDueno = usuario.id === USUARIOS.DUENO.id;

      if (p === "/api/usuarios/me" && metodo === "GET") return ok({ id_usuario: usuario.id, nombre: usuario.nombre });

      if (p === "/api/arriendos/mio" && metodo === "GET") {
        if (!yo || finalizado) return mal(404);
        return ok({ id_arriendo: ID_ARRIENDO, id_publicacion: 3, es_responsable: yo.responsable });
      }

      const mArr = p.match(/^\/api\/arriendos\/(\d+)(\/integrantes|\/tareas)?$/);
      if (mArr) {
        if (Number(mArr[1]) !== ID_ARRIENDO) return mal(403);
        const sufijo = mArr[2] ?? "";
        const puedeVerArriendo = Boolean(yo) || esDueno; // el dueño ve arriendo e integrantes, no chat ni tareas (BR-25/74)
        if (sufijo === "" && metodo === "GET") {
          if (!puedeVerArriendo) return mal(403);
          const activos = miembros.filter((m) => m.salida === null);
          return ok({
            id_arriendo: ID_ARRIENDO, id_publicacion: 3, origen: "Arrendador", estado: finalizado ? "Finalizado" : "Activo",
            cupos_totales: 3, integrantes_activos: activos.length, cupos_disponibles: 3 - activos.length,
            id_responsable: activos.find((m) => m.responsable)?.id ?? null, fecha_inicio: "2026-11-24", fecha_fin: null,
            publicacion: { titulo: "Depto Centro", comuna: { id: 1, nombre: "Temuco" }, region: { id: 9, nombre: "La Araucanía" } },
          });
        }
        if (sufijo === "/integrantes" && metodo === "GET") {
          if (!puedeVerArriendo) return mal(403);
          const soloActivos = q.get("activos") === "true";
          const filas = miembros.filter((m) => !soloActivos || m.salida === null).map((m) => ({
            id_usuario: m.id, nombre: nombreDe(m.id), foto: null, es_responsable: m.responsable,
            fecha_ingreso: m.ingreso.slice(0, 10), fecha_salida: m.salida ? m.salida.slice(0, 10) : null,
          }));
          return ok({ items: filas, siguiente_cursor: null });
        }
        if (sufijo === "/tareas") {
          if (!yo) return mal(403); // solo integrantes activos
          if (metodo === "GET") {
            const limite = Number(q.get("limite") ?? 20);
            const estado = q.get("estado");
            const desde = q.get("cursor") ? Number(q.get("cursor").split(":")[1]) : 0;
            const todas = tareas.filter((t) => (!estado || t.estado === estado) && t.id_tarea > desde).sort((a, b) => a.id_tarea - b.id_tarea);
            const items = todas.slice(0, limite);
            return ok({ items, siguiente_cursor: todas.length > limite ? `${estado ?? "Todas"}:${items[items.length - 1].id_tarea}` : null });
          }
          if (metodo === "POST") {
            const titulo = typeof cuerpo?.titulo === "string" ? cuerpo.titulo.trim() : "";
            if (titulo.length < 1 || titulo.length > 120) return mal(422);
            if (cuerpo.id_asignado !== undefined && !activo(cuerpo.id_asignado)) return mal(422);
            const t = {
              id_tarea: siguienteTarea++, id_arriendo: ID_ARRIENDO, titulo, descripcion: cuerpo.descripcion ?? null,
              id_asignado: cuerpo.id_asignado ?? null, estado: "Pendiente", id_creador: usuario.id, fecha_creacion: ahora(),
            };
            tareas.push(t);
            registro.push({ actor: usuario.id, accion: "tarea_creada", objetivo: t.id_tarea });
            return ok(t, 201);
          }
        }
        return mal(404);
      }

      const mTarea = p.match(/^\/api\/tareas\/(\d+)(\/estado)?$/);
      if (mTarea && metodo === "PATCH") {
        const t = tareas.find((x) => x.id_tarea === Number(mTarea[1]));
        if (!t) return mal(404);
        if (!yo) return mal(403); // un retirado recibe 403 incluso por id directo
        if (mTarea[2]) {
          if (cuerpo?.estado !== "Completada") return mal(422);
          if (t.id_asignado !== usuario.id) return mal(403); // solo el asignado activo; tampoco el responsable
          t.estado = "Completada";
          registro.push({ actor: usuario.id, accion: "tarea_completada", objetivo: t.id_tarea });
          return ok(t);
        }
        if (Object.keys(cuerpo ?? {}).join() !== "id_asignado" || !activo(cuerpo.id_asignado)) return mal(422);
        if (t.estado === "Completada") return mal(409);
        t.id_asignado = cuerpo.id_asignado;
        return ok(t);
      }

      if (p === "/api/conversaciones" && metodo === "GET") {
        if (!yo) return mal(403);
        return ok({ items: [{ id_conversacion: ID_CONVERSACION, nombre: "Chat del arriendo", ultimo_mensaje: null }], siguiente_cursor: null });
      }
      const mConv = p.match(/^\/api\/conversaciones\/(\d+)(\/mensajes)?$/);
      if (mConv) {
        if (Number(mConv[1]) !== ID_CONVERSACION) return mal(403);
        if (!yo) return mal(403); // retirado, dueño y admin: sin lectura ni envio, historial incluido
        if (!mConv[2]) return ok({ id_conversacion: ID_CONVERSACION, nombre: "Chat del arriendo" });
        if (metodo === "GET") {
          const limite = Number(q.get("limite") ?? 20);
          const antes = q.get("antes") ? Number(q.get("antes")) : Infinity;
          const todos = mensajes.filter((m) => m.fecha >= yo.ingreso && m.id_mensaje < antes).sort((a, b) => b.id_mensaje - a.id_mensaje);
          const items = todos.slice(0, limite).map((m) => {
            const { id_cliente: idCliente, ...resto } = m;
            return m.id_emisor === usuario.id ? { ...resto, id_cliente: idCliente } : resto; // solo se devuelve al emisor
          });
          return ok(pagina(items, limite, (m) => String(m.id_mensaje), todos.length > limite));
        }
        if (metodo === "POST") {
          const texto = cuerpo?.contenido;
          if (typeof texto !== "string" || texto.length < 1 || texto.length > 2000 || typeof cuerpo?.id_cliente !== "string") return mal(422);
          const previo = mensajes.find((m) => m.id_emisor === usuario.id && m.id_cliente === cuerpo.id_cliente);
          if (previo) return previo.contenido === texto ? ok(previo, 200) : mal(409);
          const m = { id_mensaje: siguienteMensaje++, id_conversacion: ID_CONVERSACION, id_emisor: usuario.id, contenido: texto, fecha: ahora(), id_cliente: cuerpo.id_cliente };
          mensajes.push(m);
          return ok(m, 201);
        }
      }
      return mal(404);
    };
  }

  return { cliente, incorporar, expulsar, mensajes, tareas, registro, activo, finalizado: () => finalizado };
}
