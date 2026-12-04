import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { crearCargador, plano } from "./helpers/cargarModulos.mjs";

// M4S3-D04: revocacion de la convivencia (retiro) y limpieza de simulaciones. Se prueba con almacenes y
// controladores reales conectados como lo hacen los hooks, y servicios simulados. Sin red ni Supabase.

const cargar = crearCargador({
  externos: { "@/services/httpClient": { solicitarJson: () => { throw new Error("Sin transporte real"); } } },
  entorno: { EXPO_PUBLIC_API_URL: "https://api.example.invalid" },
});
const { crearAccesoConvivencia } = cargar("src/stores/accesoConvivencia.ts");
const { crearAlmacenMiArriendo } = cargar("src/stores/miArriendo.ts");
const { crearControladorChat } = cargar("src/stores/chatArriendo.ts");
const { crearControladorTareas } = cargar("src/stores/tareasArriendo.ts");
const { adaptarArriendo } = cargar("src/services/arriendosService.ts");

const esperar = () => new Promise((r) => setTimeout(r, 0));
function diferida() {
  let resolver;
  const promesa = new Promise((r) => { resolver = r; });
  return { promesa, resolver };
}
const ok = (datos, estadoHttp = 200) => ({ exito: true, datos, estadoHttp });
const fallo = (codigo, estadoHttp) => ({ exito: false, codigo, error: `fallo ${codigo}`, ...(estadoHttp ? { estadoHttp } : {}) });

// --- fixtures de Mi arriendo ----------------------------------------------------
const arriendo = (cambios = {}) => ({
  idArriendo: 7, idPublicacion: 3, estado: "Activo", origen: "Arrendador", titulo: "Depto Centro", ubicacion: "Temuco",
  cuposTotales: 3, cuposDisponibles: 1, integrantesActivos: 2, fechaInicio: null, soyResponsable: false, ...cambios,
});
const integrante = (id, cambios = {}) => ({ idUsuario: id, nombre: `Persona ${id}`, fotoUrl: null, esResponsable: false, esPropio: false, ...cambios });
const datosArriendo = () => ({ exito: true, arriendo: arriendo(), integrantes: [integrante(7, { esPropio: true }), integrante(11)], integrantesParciales: false });
const sinPertenencia = { exito: false, codigo: "sin_pertenencia", error: "No perteneces a un arriendo activo.", estadoHttp: 404 };
const sinPermiso = { exito: false, codigo: "sin_permiso", error: "Sin permiso", estadoHttp: 403 };
const errorRed = { exito: false, codigo: "red", error: "Sin conexion" };

// --- fixtures de chat y tareas ----------------------------------------------------
const CONV = { id: "5" };
const mensaje = (n) => ({
  id: `srv-${n}`, idServidor: String(n), idCliente: null, autorNombre: "Ana", autorFotoUrl: null, texto: `Mensaje ${n}`,
  fechaIso: "2026-11-24T10:00:00.000Z", hora: "10:00", esPropio: false, estado: "confirmado",
});
const tarea = (id, cambios = {}) => ({
  idTarea: id, idArriendo: 7, titulo: `Tarea ${id}`, descripcion: null, idAsignado: null, estado: "Pendiente", idCreador: 11, fechaCreacion: null, ...cambios,
});

function serviciosChat(colas = {}) {
  const llamadas = { listarConversaciones: 0, obtenerConversacion: 0, obtenerMiIdUsuario: 0, listarMensajes: 0, enviarMensaje: 0 };
  const respuestas = {
    listarConversaciones: [ok([CONV])], obtenerConversacion: [ok(CONV)], obtenerMiIdUsuario: [ok("7")],
    listarMensajes: [ok({ mensajes: [mensaje(1), mensaje(2)], siguienteCursor: null })], enviarMensaje: [ok(mensaje(3))], ...colas,
  };
  const servicios = {};
  for (const n of Object.keys(llamadas)) {
    servicios[n] = async (...args) => {
      llamadas[n] += 1;
      const cola = respuestas[n];
      const siguiente = cola.length > 1 ? cola.shift() : cola[0];
      return typeof siguiente === "function" ? siguiente(...args) : siguiente;
    };
  }
  return { servicios, llamadas };
}

function serviciosTareas(colas = {}) {
  const llamadas = { listarTareas: 0, crearTarea: 0, asignarTarea: 0, completarTarea: 0, obtenerMiIdUsuario: 0 };
  const respuestas = { listarTareas: [ok({ tareas: [tarea(1, { idAsignado: 7 }), tarea(2)], siguienteCursor: null })], obtenerMiIdUsuario: [ok("7")], crearTarea: [], asignarTarea: [], completarTarea: [], ...colas };
  const servicios = {};
  for (const n of Object.keys(llamadas)) {
    servicios[n] = async (...args) => {
      llamadas[n] += 1;
      const cola = respuestas[n];
      const siguiente = cola.length > 1 ? cola.shift() : cola[0];
      return typeof siguiente === "function" ? siguiente(...args) : siguiente;
    };
  }
  return { servicios, llamadas };
}

/**
 * Conecta Mi arriendo, el chat y las tareas a UN almacen de acceso igual que los hooks:
 * cada uno avisa lo que descubre y reacciona a la revocacion de los demas.
 */
function convivencia({ chat = {}, tareas = {}, arriendoLectura = async () => datosArriendo() } = {}) {
  const acceso = crearAccesoConvivencia({ verificar: () => arriendoLectura() });
  const sChat = serviciosChat(chat);
  const sTareas = serviciosTareas(tareas);
  const miArriendo = crearAlmacenMiArriendo(() => arriendoLectura(), { alConfirmar: acceso.confirmar, alPerder: acceso.revocar });
  const ctrlChat = crearControladorChat({
    servicios: sChat.servicios, alPerderAcceso: acceso.revocar, accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
  });
  const ctrlTareas = crearControladorTareas({
    idArriendo: 7, servicios: sTareas.servicios, alPerderAcceso: acceso.revocar, accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
  });
  const reaccionar = () => {
    if (acceso.obtenerEstado() === "sin_acceso") {
      ctrlChat.revocar();
      ctrlTareas.revocar();
      miArriendo.revocar();
    } else if (acceso.obtenerEstado() === "con_acceso") {
      if (ctrlChat.obtenerEstado().fase === "sin_acceso") void ctrlChat.iniciar();
      if (ctrlTareas.obtenerEstado().fase === "sin_acceso") void ctrlTareas.iniciar();
    }
  };
  acceso.suscribir(reaccionar);
  return { acceso, miArriendo, ctrlChat, ctrlTareas, sChat, sTareas };
}

async function abrirTodo(c) {
  await c.miArriendo.recargar();
  await c.ctrlChat.iniciar();
  await c.ctrlTareas.iniciar();
}

const sinDatosPrivados = (c) => {
  assert.equal(c.miArriendo.obtenerEstado().tipo, "sin_pertenencia");
  assert.equal(c.ctrlChat.obtenerEstado().fase, "sin_acceso");
  assert.equal(c.ctrlChat.obtenerEstado().mensajes.length, 0);
  assert.equal(c.ctrlChat.obtenerEstado().conversacion, null);
  assert.equal(c.ctrlTareas.obtenerEstado().fase, "sin_acceso");
  assert.equal(c.ctrlTareas.obtenerEstado().tareas.length, 0);
  assert.equal(c.ctrlTareas.obtenerEstado().miIdUsuario, null);
};

// --- almacen de acceso --------------------------------------------------------------

test("el acceso empieza desconocido, avisa solo cuando cambia y se limpia al cambiar de cuenta", () => {
  const acceso = crearAccesoConvivencia();
  let avisos = 0;
  acceso.suscribir(() => { avisos += 1; });
  assert.equal(acceso.obtenerEstado(), "desconocido");
  acceso.confirmar(); acceso.confirmar();
  assert.equal(acceso.obtenerEstado(), "con_acceso");
  acceso.revocar(); acceso.revocar();
  assert.equal(acceso.obtenerEstado(), "sin_acceso");
  acceso.limpiar();
  assert.equal(acceso.obtenerEstado(), "desconocido");
  assert.equal(avisos, 3);
});

test("comprobar: pertenencia confirmada, perdida (404/403) o sin respuesta (no concede ni quita acceso)", async () => {
  const caso = async (resultado, inicial) => {
    const acceso = crearAccesoConvivencia({ verificar: async () => resultado });
    if (inicial === "con_acceso") acceso.confirmar();
    if (inicial === "sin_acceso") acceso.revocar();
    return acceso.comprobar();
  };
  assert.equal(await caso(datosArriendo(), "sin_acceso"), "con_acceso");
  assert.equal(await caso(sinPertenencia, "con_acceso"), "sin_acceso");
  assert.equal(await caso(sinPermiso, "con_acceso"), "sin_acceso");
  assert.equal(await caso(errorRed, "con_acceso"), "con_acceso");
  assert.equal(await caso(errorRed, "sin_acceso"), "sin_acceso");
  assert.equal(await caso({ exito: false, codigo: "http", error: "x", estadoHttp: 503 }, "con_acceso"), "con_acceso");
  const lanza = crearAccesoConvivencia({ verificar: async () => { throw new Error("x"); } });
  lanza.confirmar();
  assert.equal(await lanza.comprobar(), "con_acceso");
  assert.equal(await crearAccesoConvivencia().comprobar(), "desconocido");
});

test("una comprobacion vieja no pisa una revocacion o un cambio de cuenta posteriores", async () => {
  const d = diferida();
  const acceso = crearAccesoConvivencia({ verificar: () => d.promesa });
  acceso.confirmar();
  const lectura = acceso.comprobar();
  acceso.revocar(); // llega el retiro por otro camino mientras se preguntaba
  d.resolver(datosArriendo());
  await lectura;
  assert.equal(acceso.obtenerEstado(), "sin_acceso");

  const e = diferida();
  const otra = crearAccesoConvivencia({ verificar: () => e.promesa });
  const l2 = otra.comprobar();
  otra.limpiar(); // cambio de cuenta
  e.resolver(datosArriendo());
  await l2;
  assert.equal(otra.obtenerEstado(), "desconocido");
});

test("cada cuenta tiene su propio almacen: la cuenta nueva no hereda el acceso de la anterior", () => {
  const cuentaA = crearAccesoConvivencia();
  cuentaA.revocar();
  const cuentaB = crearAccesoConvivencia();
  assert.equal(cuentaB.obtenerEstado(), "desconocido");
  cuentaA.limpiar();
  assert.equal(cuentaA.obtenerEstado(), "desconocido");
});

// --- Mi arriendo ----------------------------------------------------------------------

test("Mi arriendo avisa al almacen cuando confirma o pierde la pertenencia", async () => {
  const eventos = [];
  const resultados = [datosArriendo(), sinPertenencia, sinPermiso, datosArriendo(), errorRed];
  const almacen = crearAlmacenMiArriendo(async () => resultados.shift(), { alConfirmar: () => eventos.push("confirma"), alPerder: () => eventos.push("pierde") });
  for (let i = 0; i < 5; i += 1) await almacen.recargar();
  assert.deepEqual(eventos, ["confirma", "pierde", "pierde", "confirma"], "un error de red no cambia nada");
});

test("revocar borra los datos privados de Mi arriendo (integrantes incluidos), descarta la lectura en vuelo y no avisa de vuelta", async () => {
  const eventos = [];
  const d = diferida();
  const lecturas = [async () => datosArriendo(), () => d.promesa];
  const almacen = crearAlmacenMiArriendo(() => lecturas.shift()(), { alConfirmar: () => eventos.push("confirma"), alPerder: () => eventos.push("pierde") });
  await almacen.recargar();
  assert.equal(almacen.obtenerEstado().integrantes.length, 2);
  const enVuelo = almacen.recargar();
  almacen.revocar();
  assert.deepEqual(plano(almacen.obtenerEstado()), { tipo: "sin_pertenencia" });
  d.resolver(datosArriendo()); // la lectura vieja llega tarde con datos: se descarta
  await enVuelo;
  assert.equal(almacen.obtenerEstado().tipo, "sin_pertenencia");
  assert.deepEqual(eventos, ["confirma"]);
  // sin datos que borrar, revocar no hace nada
  const vacio = crearAlmacenMiArriendo(async () => sinPertenencia);
  vacio.revocar();
  assert.equal(vacio.obtenerEstado().tipo, "cargando");
});

// --- chat ------------------------------------------------------------------------------

test("el chat avisa al detectar el retiro, y revocar borra mensajes, id propio y respuestas en vuelo", async () => {
  let avisos = 0;
  const s = serviciosChat();
  const c = crearControladorChat({ servicios: s.servicios, alPerderAcceso: () => { avisos += 1; } });
  await c.iniciar();
  assert.equal(c.obtenerEstado().fase, "listo");
  assert.equal(c.obtenerEstado().mensajes.length, 2);

  const d = diferida();
  const s2 = serviciosChat({ listarMensajes: [ok({ mensajes: [mensaje(1)], siguienteCursor: null }), () => d.promesa] });
  const c2 = crearControladorChat({ servicios: s2.servicios, alPerderAcceso: () => { avisos += 1; } });
  await c2.iniciar();
  const lectura = c2.actualizar();
  c2.revocar();
  d.resolver(ok({ mensajes: [mensaje(1), mensaje(9)], siguienteCursor: null }));
  await lectura;
  assert.equal(c2.obtenerEstado().fase, "sin_acceso");
  assert.equal(c2.obtenerEstado().mensajes.length, 0);
  assert.equal(avisos, 0, "revocar no avisa de vuelta");

  const s3 = serviciosChat({ listarMensajes: [ok({ mensajes: [mensaje(1)], siguienteCursor: null }), fallo("sin_permiso", 403)] });
  const c3 = crearControladorChat({ servicios: s3.servicios, alPerderAcceso: () => { avisos += 1; } });
  await c3.iniciar();
  await c3.actualizar();
  assert.equal(c3.obtenerEstado().fase, "sin_acceso");
  assert.equal(avisos, 1, "al detectarlo ella misma, si avisa");
});

test("una peticion de envio en vuelo cuando llega el retiro no deja el mensaje en pantalla ni lo marca como enviado", async () => {
  const d = diferida();
  const s = serviciosChat({ enviarMensaje: [() => d.promesa] });
  const c = crearControladorChat({ servicios: s.servicios, generarId: () => "11111111-1111-4111-8111-111111111111", ahoraIso: () => "2026-11-24T10:05:00.000Z" });
  await c.iniciar();
  assert.equal(c.enviar("Hola").aceptado, true);
  c.revocar();
  d.resolver(ok(mensaje(3)));
  await esperar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  assert.equal(c.obtenerEstado().mensajes.length, 0);
  assert.equal(c.enviar("Otro").aceptado, false, "con acceso revocado no se acepta enviar");
});

test("con el acceso ya revocado el chat no hace ninguna peticion, ni siquiera por ruta directa", async () => {
  const s = serviciosChat();
  const c = crearControladorChat({ servicios: s.servicios, accesoBloqueado: () => true });
  await c.iniciar();
  await c.alEnfocar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  assert.deepEqual(plano(s.llamadas), { listarConversaciones: 0, obtenerConversacion: 0, obtenerMiIdUsuario: 0, listarMensajes: 0, enviarMensaje: 0 });
});

// --- tareas ----------------------------------------------------------------------------

test("las tareas avisan al detectar el retiro, y revocar borra tareas, mi id y operaciones en vuelo", async () => {
  let avisos = 0;
  const d = diferida();
  const s = serviciosTareas({ completarTarea: [() => d.promesa] });
  const c = crearControladorTareas({ idArriendo: 7, servicios: s.servicios, alPerderAcceso: () => { avisos += 1; } });
  await c.iniciar();
  assert.equal(c.obtenerEstado().tareas.length, 2);
  const op = c.completar(1);
  c.revocar();
  d.resolver(ok(tarea(1, { idAsignado: 7, estado: "Completada" })));
  await op;
  await esperar();
  const e = c.obtenerEstado();
  assert.equal(e.fase, "sin_acceso");
  assert.equal(e.tareas.length, 0);
  assert.equal(e.miIdUsuario, null);
  assert.deepEqual(plano(e.operaciones), {});
  assert.equal(avisos, 0);

  const s2 = serviciosTareas({ listarTareas: [ok({ tareas: [tarea(1)], siguienteCursor: null }), fallo("sin_permiso", 403)] });
  const c2 = crearControladorTareas({ idArriendo: 7, servicios: s2.servicios, alPerderAcceso: () => { avisos += 1; } });
  await c2.iniciar();
  await c2.actualizar();
  assert.equal(avisos, 1);
});

test("con el acceso ya revocado las tareas no piden nada (ruta directa) y tampoco aceptan crear o completar", async () => {
  const s = serviciosTareas();
  const c = crearControladorTareas({ idArriendo: 7, servicios: s.servicios, accesoBloqueado: () => true });
  await c.iniciar();
  await c.alEnfocar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  assert.equal((await c.crear({ titulo: "x" })).aceptado, false);
  await c.completar(1);
  await c.cambiarFiltro("Pendiente");
  assert.deepEqual(plano(s.llamadas), { listarTareas: 0, crearTarea: 0, asignarTarea: 0, completarTarea: 0, obtenerMiIdUsuario: 0 });
});

// --- conjunto: retiro con pantalla abierta, segundo plano, ultimo miembro -----------------------

test("retiro con el chat abierto: el 403 del chat vacia tambien Mi arriendo y las tareas; volver atras no recupera nada", async () => {
  const c = convivencia({ chat: { listarMensajes: [ok({ mensajes: [mensaje(1)], siguienteCursor: null }), fallo("sin_permiso", 403)] } });
  await abrirTodo(c);
  assert.equal(c.miArriendo.obtenerEstado().tipo, "datos");
  assert.equal(c.ctrlTareas.obtenerEstado().tareas.length, 2);

  await c.ctrlChat.actualizar(); // el usuario actualiza el chat y el servidor ya lo retiro
  sinDatosPrivados(c);
  assert.equal(c.acceso.obtenerEstado(), "sin_acceso");
});

test("retiro con las tareas abiertas: se vacian el chat y Mi arriendo", async () => {
  const c = convivencia({ tareas: { listarTareas: [ok({ tareas: [tarea(1, { idAsignado: 7 })], siguienteCursor: null }), fallo("sin_permiso", 403)] } });
  await abrirTodo(c);
  await c.ctrlTareas.actualizar();
  sinDatosPrivados(c);
});

test("retiro durante una operacion en vuelo (completar): la respuesta tardia no devuelve la tarea ni el acceso", async () => {
  const d = diferida();
  const c = convivencia({ tareas: { completarTarea: [() => d.promesa], listarTareas: [ok({ tareas: [tarea(1, { idAsignado: 7 })], siguienteCursor: null }), fallo("sin_permiso", 403)] } });
  await abrirTodo(c);
  const op = c.ctrlTareas.completar(1);
  await c.ctrlChat.actualizar().catch(() => {});
  c.acceso.revocar(); // llega el retiro por otro camino
  d.resolver(ok(tarea(1, { idAsignado: 7, estado: "Completada" })));
  await op;
  await esperar();
  sinDatosPrivados(c);
});

test("app en segundo plano: al volver se comprueba la pertenencia y, si hubo retiro, se vacia todo sin tocar ninguna pantalla", async () => {
  let retirado = false;
  const c = convivencia({ arriendoLectura: async () => (retirado ? sinPertenencia : datosArriendo()) });
  await abrirTodo(c);
  assert.equal(c.acceso.obtenerEstado(), "con_acceso");
  retirado = true; // ocurre mientras la app esta dormida
  const antes = { ...c.sChat.llamadas };
  await c.acceso.comprobar(); // lo que hace el proveedor al volver a «active»
  sinDatosPrivados(c);
  assert.deepEqual(plano(c.sChat.llamadas), plano(antes), "no se pidio nada al chat");
});

test("tras la revocacion, ni el chat ni las tareas hacen peticiones al enfocarse; «Comprobar de nuevo» solo reabre si la API lo confirma", async () => {
  let retirado = true;
  const c = convivencia({ arriendoLectura: async () => (retirado ? sinPertenencia : datosArriendo()) });
  await abrirTodo(c);
  sinDatosPrivados(c);
  const llamadas = { chat: { ...c.sChat.llamadas }, tareas: { ...c.sTareas.llamadas } };
  await c.ctrlChat.alEnfocar();
  await c.ctrlTareas.alEnfocar();
  assert.deepEqual(plano(c.sChat.llamadas), plano(llamadas.chat));
  assert.deepEqual(plano(c.sTareas.llamadas), plano(llamadas.tareas));

  assert.equal(await c.acceso.comprobar(), "sin_acceso");
  sinDatosPrivados(c);

  retirado = false; // la persona vuelve a ser aceptada en un arriendo
  assert.equal(await c.acceso.comprobar(), "con_acceso");
  await esperar();
  await esperar();
  assert.equal(c.ctrlChat.obtenerEstado().fase, "listo");
  assert.equal(c.ctrlTareas.obtenerEstado().fase, "listo");
});

test("ultimo miembro: el arriendo finalizado (404 en Mi arriendo) tambien revoca chat y tareas", async () => {
  let finalizado = false;
  const c = convivencia({ arriendoLectura: async () => (finalizado ? sinPertenencia : datosArriendo()) });
  await abrirTodo(c);
  finalizado = true;
  await c.miArriendo.recargar();
  sinDatosPrivados(c);
});

test("responsable vacante (id_responsable null) no bloquea nada: el arriendo se lee y el chat y las tareas funcionan", async () => {
  const adaptado = adaptarArriendo({
    id_arriendo: 7, id_publicacion: 3, origen: "Arrendador", estado: "Activo", cupos_totales: 3, integrantes_activos: 2,
    cupos_disponibles: 1, id_responsable: null, fecha_inicio: "2026-11-20", fecha_fin: null,
  });
  assert.ok(adaptado, "una vacancia es un arriendo valido");
  assert.notEqual(adaptado.soyResponsable, true, "sin responsable nadie lo es, y eso no es un error");
  const c = convivencia({ tareas: { crearTarea: [ok(tarea(5, { titulo: "Sin responsable" }))] } });
  await abrirTodo(c);
  assert.equal(c.ctrlChat.obtenerEstado().fase, "listo");
  assert.equal(c.ctrlTareas.obtenerEstado().fase, "listo");
  assert.equal((await c.ctrlTareas.crear({ titulo: "Sin responsable" })).aceptado, true);
});

test("un fallo de red al comprobar o al leer Mi arriendo no revoca el acceso ni borra datos", async () => {
  let falla = false;
  const c = convivencia({ arriendoLectura: async () => (falla ? errorRed : datosArriendo()) });
  await abrirTodo(c);
  falla = true;
  await c.miArriendo.recargar();
  assert.equal(await c.acceso.comprobar(), "con_acceso");
  assert.equal(c.miArriendo.obtenerEstado().tipo, "datos");
  assert.equal(c.ctrlChat.obtenerEstado().mensajes.length, 2);
  assert.equal(c.ctrlTareas.obtenerEstado().tareas.length, 2);
});

// --- limpieza de simulaciones (analisis estatico del codigo de las rutas reales) ----------------

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

test("el camino real (Mi arriendo, chat y tareas) no importa datos ni almacenes de demostracion", () => {
  const archivos = [
    "src/app/arriendo/chat.tsx", "src/components/convivencia/MiArriendo.tsx", "src/components/tareas/PantallaTareasArriendo.tsx",
    "src/components/tareas/ContenidoTareas.tsx", "src/components/tareas/TareaFila.tsx", "src/components/tareas/FormularioTareaSheet.tsx",
    "src/components/tareas/AsignarTareaSheet.tsx", "src/hooks/useChatArriendo.ts", "src/hooks/useTareasArriendo.ts",
    "src/hooks/useMiArriendo.ts", "src/stores/chatArriendo.ts", "src/stores/tareasArriendo.ts", "src/stores/miArriendo.ts",
  ];
  for (const archivo of archivos) {
    const fuente = leer(archivo);
    assert.doesNotMatch(fuente, /from "@\/data\/|convivenciaDemo|useConvivenciaDemo|ConvivenciaDemoProvider|chatsMock|convivenciaMock/, archivo);
  }
});

test("las rutas con datos de muestra solo los muestran en modo demo; sin él, un aviso de «no disponible»", () => {
  for (const ruta of ["src/app/chats/index.tsx", "src/app/chats/[id].tsx"]) {
    const fuente = leer(ruta);
    assert.match(fuente, /CONVIVENCIA_DEMO_ACTIVA/, ruta);
    assert.match(fuente, /FuncionFueraDeAlcance/, ruta);
  }
  assert.match(leer("src/app/convivencia/tareas.tsx"), /CONVIVENCIA_DEMO_ACTIVA \? <TareasDemo \/> : <PantallaTareasArriendo \/>/);
  assert.match(leer("src/app/arriendo/index.tsx"), /CONVIVENCIA_DEMO_ACTIVA \? <DashboardArriendoDemo \/> : <MiArriendo \/>/);
  const mensajes = leer("src/app/(tabs)/mensajes.tsx");
  assert.match(mensajes, /CONVIVENCIA_DEMO_ACTIVA \? \(\s*<>\s*<Pressable style=\{styles\.tarjeta\} onPress=\{\(\) => router\.push\("\/chats"\)\}/, "«Chats» solo en demo");
});

test("no existe ninguna entrada a recordatorios ni documentos fuera del dashboard demostrativo", () => {
  const referencias = ["src/app", "src/components", "src/hooks"].flatMap((dir) => {
    const lista = [];
    const recorrer = (d) => {
      for (const e of readdirSync(new URL(`../${d}`, import.meta.url), { withFileTypes: true })) {
        const ruta = `${d}/${e.name}`;
        if (e.isDirectory()) recorrer(ruta);
        else if (/\.(tsx?|ts)$/.test(e.name) && /recordatorio|documento/i.test(readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8"))) lista.push(ruta);
      }
    };
    recorrer(dir);
    return lista;
  });
  const permitidas = new Set([
    "src/components/convivencia/DashboardArriendoDemo.tsx", "src/components/convivencia/ProximosRecordatorios.tsx",
    "src/components/convivencia/NuevoRecordatorioSheet.tsx", "src/hooks/useConvivenciaDemo.ts",
    "src/components/convivencia/FuncionFueraDeAlcance.tsx", "src/components/tareas/FormularioTareaSheet.tsx",
  ]);
  const inesperadas = referencias.filter((r) => !permitidas.has(r));
  assert.deepEqual(inesperadas, [], "recordatorios/documentos solo en los archivos de demostracion");
  // y el dashboard demo solo se monta en modo demo
  assert.match(leer("src/app/arriendo/index.tsx"), /CONVIVENCIA_DEMO_ACTIVA/);
});
