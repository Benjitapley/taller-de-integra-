import assert from "node:assert/strict";
import test from "node:test";
import { crearCargador, plano } from "./helpers/cargarModulos.mjs";
import { tablaMarkdown, verificarContrato } from "../scripts/verificar-contrato-lib.mjs";
import { USUARIOS, crearServidorContrato } from "./helpers/servidorContrato.mjs";

// M4S3-D05: dos integrantes y el dueño no residente, de punta a punta, usando los SERVICIOS y CONTROLADORES REALES
// de la app contra un servidor en memoria que aplica el contrato v2 (cap. 6) y la decision D04 de TI2.
// Es una simulacion del contrato: NO acredita la API de TI2 ni el celular (ver docs/qa/convivencia.md).

const cargar = crearCargador({
  externos: { "@/services/httpClient": { solicitarJson: () => { throw new Error("Sin transporte real"); } } },
  entorno: { EXPO_PUBLIC_API_URL: "https://api.example.invalid" },
});
const { consultarMiArriendo, consultarIntegrantes } = cargar("src/services/arriendosService.ts");
const { crearServiciosChat, obtenerMiIdUsuario } = cargar("src/services/conversacionesService.ts");
const { crearServiciosTareas } = cargar("src/services/tareasService.ts");
const { crearControladorChat } = cargar("src/stores/chatArriendo.ts");
const { crearControladorTareas } = cargar("src/stores/tareasArriendo.ts");
const { crearAccesoConvivencia } = cargar("src/stores/accesoConvivencia.ts");
const { crearAlmacenMiArriendo } = cargar("src/stores/miArriendo.ts");

const esperar = () => new Promise((r) => setTimeout(r, 0));
async function hasta(condicion, mensaje = "condicion no cumplida") {
  for (let i = 0; i < 50; i += 1) {
    if (condicion()) return;
    await esperar();
  }
  assert.fail(mensaje);
}

let contadorUuid = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++contadorUuid).padStart(12, "0")}`;

/** Todo lo que una persona usa en el telefono, conectado al servidor y entre si como en la app. */
function sesion(servidor, usuario, { enviar = servidor.cliente(usuario) } = {}) {
  const acceso = crearAccesoConvivencia({ verificar: () => consultarMiArriendo(enviar) });
  const miId = () => obtenerMiIdUsuario(enviar, "/api/usuarios/me");
  const chat = crearControladorChat({
    servicios: { ...crearServiciosChat("cuenta", enviar), obtenerMiIdUsuario: miId },
    generarId: uuid,
    alPerderAcceso: acceso.revocar,
    accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
  });
  const tareas = crearControladorTareas({
    idArriendo: 7,
    servicios: { ...crearServiciosTareas("cuenta", enviar), obtenerMiIdUsuario: miId },
    alPerderAcceso: acceso.revocar,
    accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
  });
  const miArriendo = crearAlmacenMiArriendo(() => consultarMiArriendo(enviar), { alConfirmar: acceso.confirmar, alPerder: acceso.revocar });
  acceso.suscribir(() => {
    if (acceso.obtenerEstado() === "sin_acceso") { chat.revocar(); tareas.revocar(); miArriendo.revocar(); }
  });
  return { enviar, acceso, chat, tareas, miArriendo, usuario };
}

const textos = (s) => s.chat.obtenerEstado().mensajes.map((m) => m.texto);
const idsTareas = (s) => plano(s.tareas.obtenerEstado().tareas.map((t) => t.idTarea));

/** Arriendo con Ana (responsable) y Beto; el dueño del aviso (id 20) nunca se incorpora. */
function escenario() {
  const servidor = crearServidorContrato();
  servidor.incorporar(USUARIOS.ANA);
  return servidor;
}

test("Mi arriendo con el servidor de contrato: integrante ve arriendo e integrantes; dueño, admin y ajeno no tienen arriendo propio", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const ana = await consultarMiArriendo(servidor.cliente(USUARIOS.ANA));
  assert.equal(ana.exito, true);
  assert.equal(ana.arriendo.idArriendo, 7);
  assert.equal(ana.arriendo.cuposDisponibles, 1);
  assert.equal(ana.arriendo.soyResponsable, true);
  assert.deepEqual(plano(ana.integrantes.map((i) => i.nombre)), ["Ana Soto", "Beto Díaz"]);
  const beto = await consultarMiArriendo(servidor.cliente(USUARIOS.BETO));
  assert.equal(beto.arriendo.soyResponsable, false);

  for (const ajeno of [USUARIOS.DUENO, USUARIOS.ADMIN, USUARIOS.CARO]) {
    const r = await consultarMiArriendo(servidor.cliente(ajeno));
    assert.equal(r.exito, false, ajeno.nombre);
    assert.equal(r.codigo, "sin_pertenencia", "no es residente: no tiene «Mi arriendo»");
  }
  // el dueño SI puede ver los integrantes de su aviso; el admin no
  assert.equal((await consultarIntegrantes(7, servidor.cliente(USUARIOS.DUENO))).exito, true);
  assert.equal((await consultarIntegrantes(7, servidor.cliente(USUARIOS.ADMIN))).exito, false);
});

test("dos integrantes conversan: cada uno ve solo lo posterior a su ingreso, en orden, y reconoce sus mensajes", async () => {
  const servidor = escenario();
  const ana = sesion(servidor, USUARIOS.ANA);
  await ana.chat.iniciar();
  assert.equal(ana.chat.enviar("Bienvenidos a la casa").aceptado, true);
  await hasta(() => servidor.mensajes.length === 1);

  servidor.incorporar(USUARIOS.BETO); // Beto entra DESPUES del primer mensaje
  const beto = sesion(servidor, USUARIOS.BETO);
  await beto.chat.iniciar();
  assert.deepEqual(plano(textos(beto)), [], "ingreso tardio: no ve lo anterior a su fecha de ingreso (BR-64/65)");

  ana.chat.enviar("¿Quién saca la basura hoy?");
  await hasta(() => servidor.mensajes.length === 2);
  await beto.chat.actualizar();
  assert.deepEqual(plano(textos(beto)), ["¿Quién saca la basura hoy?"]);
  assert.equal(beto.chat.obtenerEstado().mensajes[0].esPropio, false);

  beto.chat.enviar("Yo la saco");
  await hasta(() => servidor.mensajes.length === 3);
  await ana.chat.actualizar();
  assert.deepEqual(plano(textos(ana)), ["Bienvenidos a la casa", "¿Quién saca la basura hoy?", "Yo la saco"]);
  assert.deepEqual(plano(ana.chat.obtenerEstado().mensajes.map((m) => m.esPropio)), [true, true, false]);
  assert.ok(ana.chat.obtenerEstado().mensajes.every((m) => m.estado === "confirmado"));
});

test("si se pierde la respuesta de un envio, reintentar no duplica el mensaje para nadie", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const base = servidor.cliente(USUARIOS.ANA);
  let perdidas = 0;
  const conPerdida = async (ruta, opciones) => {
    const r = await base(ruta, opciones);
    if (opciones?.metodo === "POST" && perdidas === 0) {
      perdidas += 1;
      return { exito: false, codigo: "tiempo_agotado", error: "Tiempo agotado" }; // el servidor SI guardo
    }
    return r;
  };
  const ana = sesion(servidor, USUARIOS.ANA, { enviar: conPerdida });
  await ana.chat.iniciar();
  ana.chat.enviar("Hola a todos");
  await hasta(() => ana.chat.obtenerEstado().mensajes.some((m) => m.estado === "error"));
  assert.equal(servidor.mensajes.length, 1, "el servidor ya lo tenia");
  ana.chat.reintentar(ana.chat.obtenerEstado().mensajes.find((m) => m.estado === "error").id);
  await hasta(() => ana.chat.obtenerEstado().mensajes.every((m) => m.estado === "confirmado"));
  assert.equal(servidor.mensajes.length, 1, "mismo id_cliente: no se crea otro");
  const beto = sesion(servidor, USUARIOS.BETO);
  await beto.chat.iniciar();
  assert.deepEqual(plano(textos(beto)), ["Hola a todos"], "los demas lo ven una sola vez");
});

test("dueño del aviso (no residente) y admin: sin chat ni tareas, ni por conversacion directa; el 403 no deja nada en pantalla", async () => {
  const servidor = escenario();
  for (const persona of [USUARIOS.DUENO, USUARIOS.ADMIN, USUARIOS.CARO]) {
    const s = sesion(servidor, persona);
    await s.chat.iniciar();
    await s.tareas.iniciar();
    assert.equal(s.chat.obtenerEstado().fase, "sin_acceso", `${persona.nombre} chat`);
    assert.equal(s.tareas.obtenerEstado().fase, "sin_acceso", `${persona.nombre} tareas`);
    assert.equal(s.chat.obtenerEstado().mensajes.length, 0);
    assert.equal(s.tareas.obtenerEstado().tareas.length, 0);
    // por ruta directa, sin pasar por la lista
    const directo = await s.enviar("/api/conversaciones/15/mensajes?limite=20");
    assert.equal(directo.estadoHttp, 403);
    assert.equal((await s.enviar("/api/conversaciones/15/mensajes", { metodo: "POST", cuerpo: { contenido: "x", id_cliente: uuid() } })).estadoHttp, 403);
  }
  assert.equal(servidor.mensajes.length, 0, "ningun envio de un no integrante llega a guardarse");
});

test("tareas entre dos integrantes: Ana crea y asigna a Beto; solo Beto completa; Ana recibe 403 y la lista se mantiene", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const ana = sesion(servidor, USUARIOS.ANA);
  const beto = sesion(servidor, USUARIOS.BETO);
  await ana.tareas.iniciar();
  await beto.tareas.iniciar();

  const r = await ana.tareas.crear({ titulo: "Aseo de la cocina", descripcion: "Piso y mesón", idAsignado: USUARIOS.BETO.id });
  assert.equal(r.aceptado, true);
  await beto.tareas.actualizar();
  const tareaBeto = beto.tareas.obtenerEstado().tareas[0];
  assert.equal(tareaBeto.idAsignado, USUARIOS.BETO.id);
  assert.equal(beto.tareas.obtenerEstado().miIdUsuario, USUARIOS.BETO.id, "la pantalla puede ofrecerle completar");
  assert.equal(ana.tareas.obtenerEstado().miIdUsuario, USUARIOS.ANA.id);

  // Ana (responsable) intenta completarla: la UI no se lo ofrece, pero si llega al servidor responde 403
  await ana.tareas.completar(tareaBeto.idTarea);
  await esperar();
  assert.match(ana.tareas.obtenerEstado().erroresTarea[tareaBeto.idTarea], /Solo quien tiene asignada/);
  assert.equal(ana.tareas.obtenerEstado().fase, "listo", "403 por no ser el asignado NO es perder el acceso");
  assert.equal(ana.tareas.obtenerEstado().tareas[0].estado, "Pendiente");

  await beto.tareas.completar(tareaBeto.idTarea);
  await esperar();
  assert.equal(beto.tareas.obtenerEstado().tareas[0].estado, "Completada");
  await ana.tareas.actualizar();
  assert.equal(ana.tareas.obtenerEstado().tareas[0].estado, "Completada", "persiste y se ve desde otra cuenta");
  assert.equal(servidor.tareas[0].estado, "Completada");

  // una Completada no se reabre ni se reasigna
  assert.equal((await ana.enviar("/api/tareas/1/estado", { metodo: "PATCH", cuerpo: { estado: "Pendiente" } })).estadoHttp, 422);
  assert.equal((await ana.enviar("/api/tareas/1", { metodo: "PATCH", cuerpo: { id_asignado: USUARIOS.ANA.id } })).estadoHttp, 409);
});

test("asignar a alguien que no es integrante activo se rechaza y se explica; el dueño no puede crear tareas", async () => {
  const servidor = escenario();
  const ana = sesion(servidor, USUARIOS.ANA);
  await ana.tareas.iniciar();
  const r = await ana.tareas.crear({ titulo: "Compras", idAsignado: USUARIOS.CARO.id });
  assert.equal(r.aceptado, false);
  assert.match(r.mensaje, /Revisa los datos/);
  assert.equal(servidor.tareas.length, 0);
  assert.equal((await servidor.cliente(USUARIOS.DUENO)("/api/arriendos/7/tareas", { metodo: "POST", cuerpo: { titulo: "x" } })).estadoHttp, 403);
});

test("retiro por el dueño: solo el dueño puede; Beto lo pierde todo (chat, tareas, Mi arriendo) y Ana sigue igual", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const ana = sesion(servidor, USUARIOS.ANA);
  const beto = sesion(servidor, USUARIOS.BETO);
  for (const s of [ana, beto]) { await s.miArriendo.recargar(); await s.chat.iniciar(); await s.tareas.iniciar(); }
  ana.chat.enviar("Hola Beto");
  await hasta(() => servidor.mensajes.length === 1);
  await ana.tareas.crear({ titulo: "Pendiente de Beto", idAsignado: USUARIOS.BETO.id });
  await ana.tareas.crear({ titulo: "Ya hecha", idAsignado: USUARIOS.BETO.id });
  await beto.tareas.actualizar();
  await beto.tareas.completar(2);
  await esperar();

  // quien NO es dueño no retira: ni un integrante, ni el responsable, ni el admin
  for (const actor of [USUARIOS.ANA, USUARIOS.BETO, USUARIOS.ADMIN]) assert.equal(servidor.expulsar(actor, USUARIOS.BETO.id).estadoHttp, 403, actor.nombre);
  assert.equal(servidor.expulsar(USUARIOS.DUENO, USUARIOS.BETO.id, { motivo: "" }).estadoHttp, 422, "motivo vacio");
  assert.equal(servidor.expulsar(USUARIOS.DUENO, USUARIOS.BETO.id, { confirmo: false }).estadoHttp, 422, "sin confirmacion");
  assert.equal(servidor.activo(USUARIOS.BETO.id) !== null, true, "nada de lo anterior retiro a Beto");

  assert.equal(servidor.expulsar(USUARIOS.DUENO, USUARIOS.BETO.id).exito, true);
  assert.equal(servidor.expulsar(USUARIOS.DUENO, USUARIOS.BETO.id).exito, true, "repetir el retiro es inocuo");

  // Beto, con las tres pantallas abiertas, se entera en la primera accion
  await beto.chat.actualizar();
  assert.equal(beto.acceso.obtenerEstado(), "sin_acceso");
  assert.equal(beto.chat.obtenerEstado().fase, "sin_acceso");
  assert.equal(beto.chat.obtenerEstado().mensajes.length, 0, "sin historial tras el retiro");
  assert.equal(beto.tareas.obtenerEstado().fase, "sin_acceso");
  assert.equal(beto.tareas.obtenerEstado().tareas.length, 0);
  assert.equal(beto.miArriendo.obtenerEstado().tipo, "sin_pertenencia");
  assert.equal((await beto.enviar("/api/tareas/1/estado", { metodo: "PATCH", cuerpo: { estado: "Completada" } })).estadoHttp, 403, "ni por id directo");

  // Ana no nota nada salvo el cupo y sus tareas: la pendiente de Beto queda sin asignar; la completada no cambia
  await ana.tareas.actualizar();
  const ts = ana.tareas.obtenerEstado().tareas;
  assert.deepEqual(plano(ts.map((t) => [t.titulo, t.estado, t.idAsignado])), [["Pendiente de Beto", "Pendiente", null], ["Ya hecha", "Completada", USUARIOS.BETO.id]]);
  await ana.tareas.asignar(1, USUARIOS.ANA.id); // y se puede reasignar
  await esperar();
  assert.equal(ana.tareas.obtenerEstado().tareas[0].idAsignado, USUARIOS.ANA.id);
  await ana.chat.actualizar();
  assert.equal(ana.chat.obtenerEstado().fase, "listo");
  await ana.miArriendo.recargar();
  assert.equal(ana.miArriendo.obtenerEstado().arriendo.cuposDisponibles, 2);
});

test("el responsable vacante no bloquea nada: si se retira a Ana, Beto sigue usando el chat y las tareas", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const beto = sesion(servidor, USUARIOS.BETO);
  await beto.miArriendo.recargar();
  servidor.expulsar(USUARIOS.DUENO, USUARIOS.ANA.id);
  await beto.miArriendo.recargar();
  assert.equal(beto.miArriendo.obtenerEstado().tipo, "datos", "id_responsable null es un arriendo valido");
  await beto.chat.iniciar();
  await beto.tareas.iniciar();
  beto.chat.enviar("Seguimos");
  await hasta(() => servidor.mensajes.length === 1);
  assert.equal((await beto.tareas.crear({ titulo: "Sin responsable" })).aceptado, true);
});

test("ultimo integrante retirado: el arriendo finaliza y nadie conserva datos ni acceso", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const ana = sesion(servidor, USUARIOS.ANA);
  await ana.miArriendo.recargar();
  await ana.chat.iniciar();
  servidor.expulsar(USUARIOS.DUENO, USUARIOS.BETO.id);
  servidor.expulsar(USUARIOS.DUENO, USUARIOS.ANA.id);
  assert.equal(servidor.finalizado(), true);
  await ana.miArriendo.recargar();
  assert.equal(ana.miArriendo.obtenerEstado().tipo, "sin_pertenencia");
  assert.equal(ana.chat.obtenerEstado().fase, "sin_acceso");
  assert.equal(ana.tareas.obtenerEstado().fase !== "listo", true);
});

test("trazabilidad: cada mutacion deja actor y objetivo (NFR-13) y el admin no tiene ningun efecto sobre el arriendo", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const ana = sesion(servidor, USUARIOS.ANA);
  await ana.tareas.iniciar();
  await ana.tareas.crear({ titulo: "Aseo", idAsignado: USUARIOS.ANA.id });
  await ana.tareas.completar(1);
  await esperar();
  servidor.expulsar(USUARIOS.DUENO, USUARIOS.BETO.id);
  servidor.expulsar(USUARIOS.ADMIN, USUARIOS.ANA.id);
  assert.deepEqual(plano(servidor.registro), [
    { actor: 11, accion: "tarea_creada", objetivo: 1 },
    { actor: 11, accion: "tarea_completada", objetivo: 1 },
    { actor: 20, accion: "expulsion", objetivo: 12 },
  ]);
  assert.equal(servidor.activo(USUARIOS.ANA.id) !== null, true, "el rol admin no retira");
});

// --- el verificador de contrato (scripts/verificar-contrato.mjs) --------------------------------------

const app = () => ({
  consultarMiArriendo,
  listarMensajes: cargar("src/services/conversacionesService.ts").listarMensajes,
  listarTareas: cargar("src/services/tareasService.ts").listarTareas,
});

function clientes(servidor, cambios = {}) {
  return {
    ANA: servidor.cliente(USUARIOS.ANA), BETO: servidor.cliente(USUARIOS.BETO), DUENO: servidor.cliente(USUARIOS.DUENO),
    ADMIN: servidor.cliente(USUARIOS.ADMIN), RETIRADO: servidor.cliente(USUARIOS.CARO), ...cambios,
  };
}

test("el verificador de contrato no reporta diferencias contra un servidor que cumple el contrato (lecturas y mutaciones)", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const resultado = await verificarContrato({ enviarDe: clientes(servidor), app: app(), mutaciones: true });
  assert.deepEqual(plano(resultado.diferencias), [], tablaMarkdown(resultado));
  assert.ok(resultado.filas.length > 40, "cubre la matriz de permisos, la forma de las respuestas y las mutaciones");
  assert.match(tablaMarkdown(resultado), /\| Caso \| Esperado \(contrato\) \| Obtenido \|/);
});

test("el verificador SI detecta diferencias: un servidor donde el dueño o el admin leen el chat y las tareas, o donde el retirado conserva acceso", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const permisivo = await verificarContrato({
    enviarDe: clientes(servidor, { DUENO: servidor.cliente(USUARIOS.ANA), ADMIN: servidor.cliente(USUARIOS.BETO), RETIRADO: servidor.cliente(USUARIOS.ANA) }),
    app: app(),
  });
  const mal = permisivo.diferencias.map((d) => d.caso);
  for (const caso of ["DUENO: GET /api/conversaciones", "DUENO: GET /api/arriendos/{id}/tareas", "ADMIN: GET /api/arriendos/{id}/integrantes", "RETIRADO: GET /api/conversaciones/{id}/mensajes"]) {
    assert.ok(mal.includes(caso), `deberia marcar: ${caso}`);
  }
});

test("el verificador marca un 404 en lugar de 403 y un ID de conversacion ausente, sin inventar datos", async () => {
  const servidor = escenario();
  servidor.incorporar(USUARIOS.BETO);
  const base = servidor.cliente(USUARIOS.ANA);
  const sin404 = async (ruta, o) => { // un gateway que responde 404 donde el contrato exige 403
    const r = await servidor.cliente(USUARIOS.ADMIN)(ruta, o);
    return !r.exito && r.estadoHttp === 403 ? { ...r, estadoHttp: 404, codigo: "http" } : r;
  };
  const resultado = await verificarContrato({ enviarDe: clientes(servidor, { ADMIN: sin404 }), app: app() });
  const fila = resultado.filas.find((f) => f.caso === "ADMIN: GET /api/conversaciones");
  assert.deepEqual(plano([fila.esperado, fila.obtenido, fila.ok]), ["403", "404", false]);
  const sinConversaciones = await verificarContrato({
    enviarDe: clientes(servidor, { ANA: async (ruta, o) => (ruta === "/api/conversaciones" ? { exito: true, datos: { items: [], siguiente_cursor: null }, estadoHttp: 200 } : base(ruta, o)) }),
    app: app(),
  });
  assert.ok(sinConversaciones.diferencias.some((d) => d.caso.includes("devuelve la conversacion del arriendo")));
});
