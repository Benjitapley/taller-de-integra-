import { createServer } from "node:http";

const PUERTO = Number(process.env.PUERTO ?? 8787);
const RETRASO_LENTO_MS = 6000;

const ESCENARIOS = {
  "base-ti2": "LO QUE TI2 TIENE HOY (18/11): /mio y /{id} responden 5 campos, errores {detail, code} y /integrantes NO existe (404).",
  "sin-ruta": "GET /mio responde 404 «Ruta no disponible.» SIN code (el Gateway aún no tiene la ruta): no es «sin arriendo».",
  "base-ti2-sin-arriendo": "Igual que «base-ti2», pero /mio responde 404 RENTAL_NOT_FOUND (sin pertenencia activa).",
  activo: "Pertenencia activa, 3 integrantes de 4 cupos; la lista llega como arreglo simple (contrato 1.3).",
  "es-yo": "Igual que «activo», pero el servidor marca es_yo en una fila (campo no definido aún por el contrato).",
  paginas: "7 integrantes en páginas de 3 con cursor {items, siguiente_cursor}.",
  "sin-arriendo": "GET /mio responde 404 (contrato 6.1): la persona no pertenece a un arriendo activo.",
  retirado: "GET /mio responde 200 pero el detalle e integrantes responden 403 (acceso revocado).",
  "error-503": "Todas las rutas responden 503.",
  lento: `El detalle tarda ${RETRASO_LENTO_MS / 1000} s: sirve para probar respuestas tardías al cambiar de cuenta o salir.`,
  finalizado: "GET /mio indica un arriendo Finalizado (no es «Mi arriendo»).",
  "sin-publicacion": "GET /api/publicaciones/3 responde 503: el arriendo se ve con el rótulo genérico «Tu arriendo».",
  invalido: "El detalle devuelve un JSON que no cumple el contrato (respuesta_invalida).",
};

let escenario = "activo";

const INTEGRANTES = [
  { id_usuario: 11, nombre: "Camila Rojas", foto: null, es_responsable: true, fecha_ingreso: "2026-11-20", fecha_salida: null },
  { id_usuario: 12, nombre: "Tomás Fuentes", foto: null, es_responsable: false, fecha_ingreso: "2026-11-21", fecha_salida: null },
  { id_usuario: 13, nombre: "Valentina Díaz", foto: null, es_responsable: false, fecha_ingreso: "2026-11-22", fecha_salida: null },
];
const MAS_INTEGRANTES = [
  ...INTEGRANTES,
  ...[14, 15, 16, 17].map((id) => ({
    id_usuario: id, nombre: `Integrante ${id}`, foto: null, es_responsable: false, fecha_ingreso: "2026-11-23", fecha_salida: null,
  })),
];
const EX_INTEGRANTE = { id_usuario: 99, nombre: "Ex Integrante", foto: null, es_responsable: false, fecha_ingreso: "2026-11-20", fecha_salida: "2026-11-24" };

// M4S3-D03: con un escenario de tareas, el usuario simulado (id 7) es integrante del arriendo.
const YO_INTEGRANTE = { id_usuario: 7, nombre: "Tomás Fuentes", foto: null, es_responsable: false, fecha_ingreso: "2026-11-20", fecha_salida: null };
let incluirYo = false;

function activos() {
  if (incluirYo) return [YO_INTEGRANTE, INTEGRANTES[0], INTEGRANTES[1]];
  return escenario === "paginas" ? MAS_INTEGRANTES : INTEGRANTES;
}

function detalle() {
  const integrantes = activos().length;
  const cupos = escenario === "paginas" ? 8 : 4;
  return {
    id_arriendo: 7,
    id_publicacion: 3,
    origen: "Arrendador",
    estado: "Activo",
    cupos_totales: cupos,
    integrantes_activos: integrantes,
    cupos_disponibles: cupos - integrantes,
    id_responsable: 11,
    fecha_inicio: "2026-11-20",
    fecha_fin: null,
  };
}

const PUBLICACION = {
  id_publicacion: 3,
  tipo: "Arrendador",
  titulo: "Departamento céntrico, 3 dormitorios",
  ubicacion: "Temuco, La Araucanía",
  region: { id: 9, nombre: "La Araucanía" },
  comuna: { id: 9101, nombre: "Temuco" },
  estado: "Activa",
};

const CABECERAS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};

function responder(res, estado, cuerpo) {
  res.writeHead(estado, CABECERAS);
  res.end(cuerpo === undefined ? undefined : JSON.stringify(cuerpo));
}

const esBase = () => escenario.startsWith("base-ti2");
const CODES_BASE = {
  no_encontrado: "RENTAL_NOT_FOUND", no_autenticado: "UNAUTHENTICATED", sin_permiso: "FORBIDDEN",
  dependencia_no_disponible: "DEPENDENCY_UNAVAILABLE", validacion: "INVALID_REQUEST", metodo_no_permitido: "INVALID_REQUEST",
};
const error = (res, estado, codigo, mensaje) => (esBase()
  ? responder(res, estado, { detail: mensaje, code: CODES_BASE[codigo] ?? "INVALID_REQUEST" })
  : responder(res, estado, { codigo, mensaje }));

const rental = () => ({ id_arriendo: 7, id_publicacion: 3, cupos_totales: 4, version_capacidad: 1, ocupacion: INTEGRANTES.length });

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));


// ---------------------------------------------------------------------------
// Chat del arriendo (M4S3-D02). Contrato Sprint 3 v2, cap. 6.4. SOLO DESARROLLO.
// El usuario simulado es id_usuario 7. Se cambia de escenario con GET /__chat/<nombre>
// (reinicia los mensajes). Es independiente de los escenarios de Mi arriendo.
// ---------------------------------------------------------------------------
const ESCENARIOS_CHAT = {
  chat: "Conversación con 6 mensajes de 3 integrantes; el usuario es el id 7.",
  "chat-vacio": "Conversación sin mensajes.",
  "chat-historial": "75 mensajes con días distintos: páginas de 20 hacia atrás con cursor «antes» (prueba 4 páginas).",
  "chat-ingreso-tardio": "20 mensajes, pero la API solo entrega los posteriores a tu ingreso (id 8 en adelante).",
  "chat-envio-falla-una-vez": "El primer POST de cada mensaje se guarda pero responde 503; el reintento con el mismo id_cliente devuelve el mismo mensaje (no duplica).",
  "chat-llegan-mensajes": "Cada lectura de la primera página agrega un mensaje nuevo de otro integrante (hasta 5): prueba «Actualizar».",
  "chat-sin-conversacion": "GET /api/conversaciones devuelve la lista vacía.",
  "chat-retirado": "Conversación y mensajes responden 403 sin_permiso (retiro durante la lectura).",
  "chat-perfil-sin-id": "El perfil no trae id_usuario: los mensajes propios se reconocen por id_cliente.",
};
let escenarioChat = "chat";
const YO = 7;
const OTRO = 8;
const TERCERO = 9;
const ID_CONVERSACION = 15;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let mensajes = [];
let siguienteIdMensaje = 1;
const porIdCliente = new Map();
const yaFallaron = new Set();
let nuevosEntregados = 0;

const uuidSemilla = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const errorContrato = (res, estado, codigo, mensaje) => responder(res, estado, { codigo, mensaje });

function agregarMensaje(idEmisor, contenido, idCliente = null, minutosAtras = 0) {
  const idMensaje = siguienteIdMensaje++;
  const mensaje = {
    id_mensaje: idMensaje,
    id_conversacion: ID_CONVERSACION,
    id_emisor: idEmisor,
    contenido,
    fecha: new Date(Date.now() - minutosAtras * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z"),
    // Contrato 6.4: id_cliente solo se devuelve al emisor.
    id_cliente: idEmisor === YO ? (idCliente ?? uuidSemilla(idMensaje)) : null,
  };
  mensajes.push(mensaje);
  if (mensaje.id_cliente) porIdCliente.set(mensaje.id_cliente, mensaje);
  return mensaje;
}

function reiniciarChat(nombre) {
  escenarioChat = nombre;
  mensajes = [];
  siguienteIdMensaje = 1;
  porIdCliente.clear();
  yaFallaron.clear();
  nuevosEntregados = 0;
  if (nombre === "chat-vacio" || nombre === "chat-sin-conversacion") return;
  const base = [
    [OTRO, "Hola, ¿cómo estamos con las cosas de la casa?"],
    [YO, "Bien. ¿Alguien compra pan?"],
    [TERCERO, "Yo paso por el supermercado"],
    [OTRO, "Perfecto, gracias"],
    [YO, "¿Quién saca la basura hoy?"],
    [OTRO, "Me toca a mí"],
  ];
  if (nombre === "chat-historial" || nombre === "chat-ingreso-tardio") {
    const total = nombre === "chat-historial" ? 75 : 20;
    for (let i = 0; i < total; i++) {
      agregarMensaje([OTRO, YO, TERCERO][i % 3], `Mensaje ${i + 1} del historial`, null, (total - i) * 90);
    }
    return;
  }
  base.forEach(([emisor, texto], i) => agregarMensaje(emisor, texto, null, (base.length - i) * 7));
}
reiniciarChat("chat");

async function leerCuerpo(req) {
  const partes = [];
  for await (const parte of req) partes.push(parte);
  try {
    return JSON.parse(Buffer.concat(partes).toString("utf8"));
  } catch {
    return undefined;
  }
}

async function enviarMensaje(req, res) {
  const cuerpo = await leerCuerpo(req);
  const contenido = cuerpo?.contenido;
  const idCliente = cuerpo?.id_cliente;
  const valido = typeof contenido === "string" && contenido.length >= 1 && contenido.length <= 2000
    && typeof idCliente === "string" && UUID_RE.test(idCliente);
  if (!valido) return errorContrato(res, 422, "validacion", "contenido (1-2000) e id_cliente (uuid) son obligatorios.");

  const clave = idCliente.toLowerCase();
  const previo = porIdCliente.get(clave);
  if (previo) {
    // Reintento: mismo id_cliente y mismo contenido -> el mismo mensaje, sin duplicar.
    if (previo.contenido !== contenido) return errorContrato(res, 409, "estado_invalido", "El id_cliente ya se usó con otro contenido.");
    return responder(res, 200, previo);
  }
  const nuevo = agregarMensaje(YO, contenido, clave);
  if (escenarioChat === "chat-envio-falla-una-vez" && !yaFallaron.has(clave)) {
    // El mensaje queda guardado pero la respuesta se «pierde»: el cliente debe reintentar con el mismo id_cliente.
    yaFallaron.add(clave);
    return errorContrato(res, 503, "dependencia_no_disponible", "La respuesta no pudo completarse.");
  }
  return responder(res, 201, nuevo);
}

/** Devuelve true si la petición era del chat (o del perfil que el chat consulta) y ya se respondió. */
async function manejarChat(req, res, url) {
  if (req.method === "GET" && (url.pathname === "/usuarios/me" || url.pathname === "/api/usuarios/me")) {
    responder(res, 200, {
      nombre: "Tomás Fuentes", edad: 22, ocupacion: "Estudiante", ciudad: "Temuco",
      breve_descripcion: null, sobre_mi: null, foto_perfil: null,
      ...(escenarioChat === "chat-perfil-sin-id" ? {} : { id_usuario: YO }),
    });
    return true;
  }

  const ruta = url.pathname.match(/^\/api\/conversaciones(?:\/([1-9]\d*))?(\/mensajes)?$/);
  if (!ruta) return false;
  const [, id, esMensajes] = ruta;

  if (escenarioChat === "chat-retirado") {
    errorContrato(res, 403, "sin_permiso", "No eres participante activo de esta conversación.");
    return true;
  }
  if (!id) {
    const items = escenarioChat === "chat-sin-conversacion" ? [] : [{ id_conversacion: ID_CONVERSACION, nombre: "Chat del arriendo", ultimo_mensaje: null }];
    responder(res, 200, { items, siguiente_cursor: null });
    return true;
  }
  if (Number(id) !== ID_CONVERSACION) {
    errorContrato(res, 403, "sin_permiso", "No eres participante activo de esta conversación.");
    return true;
  }
  if (!esMensajes) {
    responder(res, 200, { id_conversacion: ID_CONVERSACION, nombre: "Chat del arriendo" });
    return true;
  }
  if (req.method === "POST") {
    await enviarMensaje(req, res);
    return true;
  }

  const limite = Number(url.searchParams.get("limite") ?? 20);
  if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
    errorContrato(res, 422, "validacion", "limite fuera de rango (1-100).");
    return true;
  }
  const antesTexto = url.searchParams.get("antes");
  let antes = Infinity;
  if (antesTexto !== null) {
    antes = Number(antesTexto);
    if (!Number.isInteger(antes) || antes < 1) {
      errorContrato(res, 422, "validacion", "cursor inválido.");
      return true;
    }
  }
  if (escenarioChat === "chat-llegan-mensajes" && antesTexto === null && nuevosEntregados < 5) {
    nuevosEntregados += 1;
    agregarMensaje(OTRO, `Mensaje nuevo ${nuevosEntregados} (llegó mientras mirabas)`);
  }
  // Ventana de lectura: quien ingresó tarde no ve lo anterior a su ingreso (contrato 6.4).
  const desde = escenarioChat === "chat-ingreso-tardio" ? 8 : 1;
  const candidatos = mensajes
    .filter((m) => m.id_mensaje >= desde && m.id_mensaje < antes)
    .sort((a, b) => b.id_mensaje - a.id_mensaje);
  const items = candidatos.slice(0, limite);
  const hayMas = candidatos.length > limite;
  responder(res, 200, { items, siguiente_cursor: hayMas ? String(items[items.length - 1].id_mensaje) : null });
  return true;
}


// ---------------------------------------------------------------------------
// Tareas del arriendo (M4S3-D03). Contrato Sprint 3 v2, cap. 6.3 + decision D04. SOLO DESARROLLO.
// Se cambia de escenario con GET /__tareas/<nombre> (reinicia las tareas). El usuario simulado es
// id_usuario 7 e integrante del arriendo 7 (con 11 y 12). Es independiente del chat.
// Reglas que imita: solo integrantes activos; solo el asignado completa (otro: 403); PATCH
// /api/tareas/{id} solo acepta id_asignado; sin borrado, fecha limite ni reapertura.
// ---------------------------------------------------------------------------
const ESCENARIOS_TAREAS = {
  tareas: "6 tareas: 4 pendientes (1 asignada a ti, 1 a Camila, 1 sin asignar, 1 a Valentina) y 2 completadas.",
  "tareas-vacio": "Sin tareas.",
  "tareas-paginas": "55 tareas, páginas de 20 con cursor (prueba «Cargar más tareas» y el filtro).",
  "tareas-retirado": "Todas las rutas de tareas responden 403 sin_permiso (retiro durante el uso).",
  "tareas-retiro-al-completar": "Lista y creación funcionan, pero completar y asignar responden 403 y la siguiente lectura también (te retiran en ese momento).",
  "tareas-falla-crear": "El primer POST de cada título se guarda pero responde 503 (la respuesta se «pierde»): al reintentar queda duplicada, porque no hay Idempotency-Key.",
  "tareas-lento": "La lista tarda 6 s: prueba respuestas tardías al cambiar de filtro, de cuenta o al salir.",
};
let retirado = false;
let escenarioTareas = null;
let tareas = [];
let siguienteIdTarea = 1;
let tareasPerdidas = false;
const tituloYaFallo = new Set();
const ID_TAREAS_ARRIENDO = 7;
const IDS_INTEGRANTES = [7, 11, 12];

function agregarTarea(titulo, idAsignado = null, estado = "Pendiente", descripcion = null) {
  const tarea = {
    id_tarea: siguienteIdTarea++, id_arriendo: ID_TAREAS_ARRIENDO, titulo, descripcion,
    id_asignado: idAsignado, estado, id_creador: 11,
    fecha_creacion: new Date(Date.now() - (60 - siguienteIdTarea) * 3_600_000).toISOString().replace(/\.\d{3}Z$/, "Z"),
  };
  tareas.push(tarea);
  return tarea;
}

function reiniciarTareas(nombre) {
  escenarioTareas = nombre;
  incluirYo = true;
  tareas = [];
  siguienteIdTarea = 1;
  tareasPerdidas = false;
  tituloYaFallo.clear();
  if (nombre === "tareas-vacio") return;
  if (nombre === "tareas-paginas") {
    for (let i = 1; i <= 55; i++) agregarTarea(`Tarea de prueba ${i}`, IDS_INTEGRANTES[i % 3], i % 4 === 0 ? "Completada" : "Pendiente");
    return;
  }
  agregarTarea("Aseo de la cocina", 7, "Pendiente", "Piso, mesón y loza pendiente");
  agregarTarea("Sacar la basura", 11);
  agregarTarea("Comprar pan y leche");
  agregarTarea("Regar las plantas", 12);
  agregarTarea("Limpiar el baño", 7, "Completada");
  agregarTarea("Pagar la cuenta de internet", 11, "Completada");
}

const sinAccesoTareas = (res) => errorContrato(res, 403, "sin_permiso", "No eres integrante activo de este arriendo.");

/** Devuelve true si la petición era de tareas y ya se respondió. */
async function manejarTareas(req, res, url) {
  const lista = url.pathname.match(/^\/api\/arriendos\/([1-9]\d*)\/tareas$/);
  const una = url.pathname.match(/^\/api\/tareas\/([1-9]\d*)(\/estado)?$/);
  if (!lista && !una) return false;
  if (escenarioTareas === null) {
    responder(res, 404, { detail: "Ruta no disponible." });
    return true;
  }
  if (escenarioTareas === "tareas-retirado" || tareasPerdidas) {
    sinAccesoTareas(res);
    return true;
  }

  if (lista) {
    if (Number(lista[1]) !== ID_TAREAS_ARRIENDO) {
      sinAccesoTareas(res);
      return true;
    }
    if (req.method === "POST") {
      const cuerpo = await leerCuerpo(req);
      const titulo = typeof cuerpo?.titulo === "string" ? cuerpo.titulo.trim() : "";
      const descripcion = cuerpo?.descripcion;
      const asignado = cuerpo?.id_asignado;
      const clavesPermitidas = ["titulo", "descripcion", "id_asignado"];
      const valido = cuerpo && typeof cuerpo === "object"
        && Object.keys(cuerpo).every((k) => clavesPermitidas.includes(k))
        && titulo.length >= 1 && titulo.length <= 120
        && (descripcion === undefined || (typeof descripcion === "string" && descripcion.length <= 1000))
        && (asignado === undefined || IDS_INTEGRANTES.includes(asignado));
      if (!valido) {
        errorContrato(res, 422, "validacion", "titulo (1-120), descripcion (<=1000) e id_asignado (integrante activo).");
        return true;
      }
      const nueva = agregarTarea(titulo, asignado ?? null, "Pendiente", descripcion ?? null);
      if (escenarioTareas === "tareas-falla-crear" && !tituloYaFallo.has(titulo)) {
        tituloYaFallo.add(titulo);
        errorContrato(res, 503, "dependencia_no_disponible", "La respuesta no pudo completarse.");
        return true;
      }
      responder(res, 201, nueva);
      return true;
    }

    const limite = Number(url.searchParams.get("limite") ?? 20);
    if (!Number.isInteger(limite) || limite < 1 || limite > 100) {
      errorContrato(res, 422, "validacion", "limite fuera de rango (1-100).");
      return true;
    }
    const estadoFiltro = url.searchParams.get("estado");
    if (estadoFiltro !== null && !["Pendiente", "Completada"].includes(estadoFiltro)) {
      errorContrato(res, 422, "validacion", "estado inválido.");
      return true;
    }
    const cursor = url.searchParams.get("cursor");
    let desde = 0;
    if (cursor !== null) {
      // El cursor queda ligado al filtro: uno de otro filtro es inválido (contrato 1.3).
      const m = cursor.match(/^(Todas|Pendiente|Completada):(\d+)$/);
      if (!m || m[1] !== (estadoFiltro ?? "Todas")) {
        errorContrato(res, 422, "validacion", "cursor inválido.");
        return true;
      }
      desde = Number(m[2]);
    }
    if (escenarioTareas === "tareas-lento") await esperar(RETRASO_LENTO_MS);
    // Orden total estable: id_tarea ascendente (keyset por id).
    const candidatas = tareas.filter((t) => (estadoFiltro === null || t.estado === estadoFiltro) && t.id_tarea > desde)
      .sort((a, b) => a.id_tarea - b.id_tarea);
    const items = candidatas.slice(0, limite);
    const hayMas = candidatas.length > limite;
    responder(res, 200, { items, siguiente_cursor: hayMas ? `${estadoFiltro ?? "Todas"}:${items[items.length - 1].id_tarea}` : null });
    return true;
  }

  const tarea = tareas.find((t) => t.id_tarea === Number(una[1]));
  if (!tarea) {
    errorContrato(res, 404, "no_encontrado", "La tarea no existe.");
    return true;
  }
  if (req.method !== "PATCH") {
    errorContrato(res, 405, "metodo_no_permitido", "Método no permitido.");
    return true;
  }
  const cuerpo = await leerCuerpo(req);
  if (escenarioTareas === "tareas-retiro-al-completar") {
    tareasPerdidas = true;
    sinAccesoTareas(res);
    return true;
  }

  if (una[2]) {
    // PATCH /api/tareas/{id}/estado: solo "Completada", y solo el asignado activo.
    if (cuerpo?.estado !== "Completada" || Object.keys(cuerpo).length !== 1) {
      errorContrato(res, 422, "validacion", "Solo se acepta estado = Completada (no se reabre).");
      return true;
    }
    if (tarea.id_asignado !== 7) {
      errorContrato(res, 403, "sin_permiso", "Solo el asignado activo puede completar la tarea.");
      return true;
    }
    if (tarea.estado === "Completada") {
      errorContrato(res, 409, "estado_invalido", "La tarea ya está completada.");
      return true;
    }
    tarea.estado = "Completada";
    responder(res, 200, tarea);
    return true;
  }

  // PATCH /api/tareas/{id}: solo id_asignado (integrante activo).
  if (!cuerpo || Object.keys(cuerpo).length !== 1 || !IDS_INTEGRANTES.includes(cuerpo.id_asignado)) {
    errorContrato(res, 422, "validacion", "Solo se acepta id_asignado de un integrante activo.");
    return true;
  }
  if (tarea.estado === "Completada") {
    errorContrato(res, 409, "estado_invalido", "No se reasigna una tarea completada.");
    return true;
  }
  tarea.id_asignado = cuerpo.id_asignado;
  responder(res, 200, tarea);
  return true;
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://mock.local");

  if (req.method === "OPTIONS") return responder(res, 204);

  const cambio = url.pathname.match(/^\/__escenario\/([a-z0-9-]+)$/);
  if (cambio) {
    if (!(cambio[1] in ESCENARIOS)) return responder(res, 404, { detail: "Escenario desconocido.", disponibles: Object.keys(ESCENARIOS) });
    escenario = cambio[1];
    incluirYo = false;
    escenarioTareas = null;
    console.log(`Escenario: ${escenario}`);
    return responder(res, 200, { escenario, descripcion: ESCENARIOS[escenario] });
  }

  const cambioChat = url.pathname.match(/^\/__chat\/([a-z0-9-]+)$/);
  if (cambioChat) {
    if (!(cambioChat[1] in ESCENARIOS_CHAT)) return responder(res, 404, { detail: "Escenario de chat desconocido.", disponibles: Object.keys(ESCENARIOS_CHAT) });
    reiniciarChat(cambioChat[1]);
    console.log(`Escenario de chat: ${escenarioChat}`);
    return responder(res, 200, { escenario: escenarioChat, descripcion: ESCENARIOS_CHAT[escenarioChat] });
  }

  const cambioTareas = url.pathname.match(/^\/__tareas\/([a-z0-9-]+)$/);
  if (cambioTareas) {
    if (!(cambioTareas[1] in ESCENARIOS_TAREAS)) return responder(res, 404, { detail: "Escenario de tareas desconocido.", disponibles: Object.keys(ESCENARIOS_TAREAS) });
    escenario = "activo";
    reiniciarTareas(cambioTareas[1]);
    console.log(`Escenario de tareas: ${escenarioTareas}`);
    return responder(res, 200, { escenario: escenarioTareas, descripcion: ESCENARIOS_TAREAS[escenarioTareas] });
  }

  const envioChat = req.method === "POST" && /^\/api\/conversaciones\/[1-9]\d*\/mensajes$/.test(url.pathname);
  const envioTareas = (req.method === "POST" && /^\/api\/arriendos\/[1-9]\d*\/tareas$/.test(url.pathname))
    || (req.method === "PATCH" && /^\/api\/tareas\/[1-9]\d*(\/estado)?$/.test(url.pathname));
  if (req.method !== "GET" && !envioChat && !envioTareas) return error(res, 405, "metodo_no_permitido", "Método no permitido.");

  if (!/^Bearer\s+\S+$/.test(req.headers.authorization ?? "")) return error(res, 401, "no_autenticado", "Se requiere sesión válida.");

  if (escenario === "error-503") return error(res, 503, "dependencia_no_disponible", "Otro servicio no respondió.");

  // M4S3-D04: simula el retiro del usuario con las pantallas abiertas. GET /__retiro lo retira;
  // GET /__reingreso lo devuelve al arriendo. Contrato 1.4: Mi arriendo da 404 (no hay arriendo activo) y
  // cualquier recurso del arriendo (integrantes, chat, tareas) da 403 sin_permiso, historial incluido.
  if (url.pathname === "/__retiro" || url.pathname === "/__reingreso") {
    retirado = url.pathname === "/__retiro";
    console.log(retirado ? "Usuario RETIRADO del arriendo" : "Usuario de vuelta en el arriendo");
    return responder(res, 200, { retirado });
  }
  if (retirado) {
    if (url.pathname === "/api/arriendos/mio") return errorContrato(res, 404, "no_encontrado", "No tienes un arriendo activo.");
    if (/^\/api\/(arriendos\/[1-9]\d*|conversaciones|tareas)/.test(url.pathname)) {
      return errorContrato(res, 403, "sin_permiso", "Ya no eres integrante activo de este arriendo.");
    }
  }

  if (await manejarChat(req, res, url)) return;
  if (await manejarTareas(req, res, url)) return;

  if (url.pathname === "/api/arriendos/mio") {
    if (escenario === "sin-ruta") return responder(res, 404, { detail: "Ruta no disponible." });
    if (escenario === "sin-arriendo" || escenario === "base-ti2-sin-arriendo") {
      return error(res, 404, "no_encontrado", "No perteneces a un arriendo activo.");
    }
    if (esBase()) return responder(res, 200, rental());
    return responder(res, 200, {
      id_arriendo: 7,
      estado: escenario === "finalizado" ? "Finalizado" : "Activo",
      origen: "Arrendador",
      es_responsable: false,
    });
  }

  if (url.pathname === "/api/publicaciones/3") {
    if (escenario === "sin-publicacion") return error(res, 503, "dependencia_no_disponible", "Otro servicio no respondió.");
    return responder(res, 200, PUBLICACION);
  }

  const ruta = url.pathname.match(/^\/api\/arriendos\/([1-9]\d*)(\/integrantes)?$/);
  if (!ruta) return responder(res, 404, { detail: "Ruta no disponible." });
  if (ruta[1] !== "7") return error(res, 404, "no_encontrado", "Arriendo no encontrado.");
  if (escenario === "retirado") return error(res, 403, "sin_permiso", "No tienes acceso a este arriendo.");

  if (esBase() && ruta[2]) return responder(res, 404, { detail: "Ruta no disponible." });

  if (!ruta[2]) {
    if (esBase()) return responder(res, 200, rental());
    if (escenario === "lento") await esperar(RETRASO_LENTO_MS);
    if (escenario === "invalido") return responder(res, 200, { id_arriendo: 7, estado: "Activo" });
    return responder(res, 200, detalle());
  }

  const limite = Number(url.searchParams.get("limite") ?? 20);
  if (!Number.isInteger(limite) || limite < 1 || limite > 100) return error(res, 422, "validacion", "limite fuera de rango (1-100).");
  let todos = url.searchParams.get("activos") === "true" ? activos() : [...activos(), EX_INTEGRANTE];
  if (escenario === "es-yo") todos = todos.map((i) => (i.id_usuario === 12 ? { ...i, es_yo: true } : i));

  if (escenario !== "paginas") return responder(res, 200, todos);

  const tamano = Math.min(limite, 3);
  const inicio = Number((url.searchParams.get("cursor") ?? "p0").replace(/^p/, ""));
  if (!Number.isInteger(inicio) || inicio < 0) return error(res, 422, "validacion", "cursor inválido.");
  const siguiente = inicio + tamano < todos.length ? `p${inicio + tamano}` : null;
  return responder(res, 200, { items: todos.slice(inicio, inicio + tamano), siguiente_cursor: siguiente });
}).listen(PUERTO, () => {
  console.log(`Mock de /api/arriendos en el puerto ${PUERTO} (SOLO DESARROLLO; no acredita integración).`);
  console.log("Escenarios (GET /__escenario/<nombre>):");
  for (const [nombre, descripcion] of Object.entries(ESCENARIOS)) console.log(`  ${nombre.padEnd(16)} ${descripcion}`);
  console.log(`Escenario inicial: ${escenario}`);
  console.log("Chat del arriendo (GET /__chat/<nombre>, reinicia los mensajes):");
  for (const [nombre, descripcion] of Object.entries(ESCENARIOS_CHAT)) console.log(`  ${nombre.padEnd(26)} ${descripcion}`);
  console.log(`Escenario de chat inicial: ${escenarioChat}`);
  console.log("Retiro con pantallas abiertas: GET /__retiro (te retira) y GET /__reingreso (vuelves).");
  console.log("Tareas del arriendo (GET /__tareas/<nombre>, activa el arriendo 7 con tu usuario y reinicia las tareas):");
  for (const [nombre, descripcion] of Object.entries(ESCENARIOS_TAREAS)) console.log(`  ${nombre.padEnd(28)} ${descripcion}`);
});
