import assert from "node:assert/strict";
import test from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { crearCargador, plano } from "./helpers/cargarModulos.mjs";

// M4S3-D03: pruebas del servicio, el controlador y la pantalla de tareas del arriendo con
// transporte y servicios simulados. Sin Supabase, sin .env, sin red.

const host = (etiqueta, extra = () => ({})) =>
  function Host(props) { return React.createElement(etiqueta, extra(props), props.children); };

const externos = {
  "react-native": {
    View: host("div"),
    Text: host("span"),
    Image: (props) => React.createElement("img", { src: props.source?.uri }),
    Pressable: host("button", (p) => ({ disabled: Boolean(p.disabled) })),
    ScrollView: host("main"),
    KeyboardAvoidingView: host("div"),
    Modal: (props) => (props.visible ? React.createElement("section", { "data-modal": true }, props.children) : null),
    TextInput: (props) => React.createElement("input", { placeholder: props.placeholder, maxLength: props.maxLength }),
    ActivityIndicator: () => React.createElement("span", null, "indicador"),
    FlatList: (props) => React.createElement(
      "ul",
      null,
      props.data.length === 0 ? props.ListEmptyComponent : props.data.map((item, i) => React.createElement("li", { key: props.keyExtractor(item, i) }, props.renderItem({ item, index: i }))),
      props.ListFooterComponent,
    ),
    Platform: { OS: "android" },
    StyleSheet: { create: (estilos) => estilos },
  },
  "@expo/vector-icons": { Ionicons: (props) => React.createElement("i", { "data-icono": props.name }) },
  "@/services/httpClient": { solicitarJson: () => { throw new Error("Sin transporte real"); } },
};

const cargar = crearCargador({ externos });
const servicio = cargar("src/services/tareasService.ts");
const { crearControladorTareas, ordenarTareas, fusionarTareas } = cargar("src/stores/tareasArriendo.ts");
const ContenidoTareas = cargar("src/components/tareas/ContenidoTareas.tsx").default;
const { normalizarTituloTarea, normalizarDescripcionTarea } = cargar("src/utils/tareasTexto.ts");
const { ESTADO_TAREAS_INICIAL } = cargar("src/stores/tareasArriendo.ts");

const ARRIENDO = 7;
const YO = 7; // mi id_usuario

// --- servicio -----------------------------------------------------------------

const dto = (id, cambios = {}) => ({
  id_tarea: id, id_arriendo: ARRIENDO, titulo: `Tarea ${id}`, descripcion: null, id_asignado: null,
  estado: "Pendiente", id_creador: 11, fecha_creacion: "2026-11-24T15:04:05Z", ...cambios,
});
const pagina = (items, cursor = null) => ({ items, siguiente_cursor: cursor });
const ok = (datos, estadoHttp = 200) => ({ exito: true, datos, estadoHttp });
const fallo = (codigo, estadoHttp) => ({ exito: false, codigo, error: `fallo ${codigo}`, ...(estadoHttp ? { estadoHttp } : {}) });

function transporte(...respuestas) {
  const llamadas = [];
  const enviar = async (ruta, opciones) => {
    llamadas.push({ ruta, opciones: opciones ?? {} });
    const siguiente = respuestas.shift();
    assert.ok(siguiente !== undefined, `Sin respuesta preparada para ${ruta}`);
    return siguiente;
  };
  return { enviar, llamadas };
}

test("la lista pide limite 20, agrega estado y cursor solo cuando corresponde y respeta el filtro", async () => {
  const t = transporte(ok(pagina([])), ok(pagina([])), ok(pagina([])));
  await servicio.listarTareas(ARRIENDO, {}, t.enviar);
  await servicio.listarTareas(ARRIENDO, { filtro: "Pendiente", cursor: "c/1=2" }, t.enviar);
  await servicio.listarTareas(ARRIENDO, { filtro: "Todas", limite: 5 }, t.enviar);
  assert.deepEqual(t.llamadas.map((l) => l.ruta), [
    "/api/arriendos/7/tareas?limite=20",
    "/api/arriendos/7/tareas?limite=20&estado=Pendiente&cursor=c%2F1%3D2",
    "/api/arriendos/7/tareas?limite=5",
  ]);
  assert.ok(t.llamadas.every((l) => l.opciones.metodo === undefined || l.opciones.metodo === "GET"));
});

test("una consulta mal formada no sale a la red", async () => {
  const t = transporte();
  for (const [id, opciones] of [[0, {}], [ARRIENDO, { limite: 0 }], [ARRIENDO, { limite: 101 }], [ARRIENDO, { filtro: "Cancelada" }], [ARRIENDO, { cursor: "  " }]]) {
    const r = await servicio.listarTareas(id, opciones, t.enviar);
    assert.equal(r.exito, false);
    assert.equal(r.codigo, "peticion_invalida");
  }
  assert.equal(t.llamadas.length, 0);
});

test("la pagina convierte el DTO, descarta repetidos y conserva el cursor", async () => {
  const t = transporte(ok(pagina([dto(1, { id_asignado: 12, descripcion: " Lavar " }), dto(1), dto(2, { estado: "Completada" })], "abc")));
  const r = await servicio.listarTareas(ARRIENDO, {}, t.enviar);
  assert.equal(r.exito, true);
  assert.equal(r.datos.siguienteCursor, "abc");
  assert.deepEqual(plano(r.datos.tareas.map((x) => [x.idTarea, x.idAsignado, x.estado, x.descripcion])), [[1, 12, "Pendiente", "Lavar"], [2, null, "Completada", null]]);
});

test("respuestas que no cumplen el contrato son respuesta_invalida, nunca tareas inventadas", async () => {
  const largo = "x".repeat(121);
  const casos = [
    ok(null), ok([]), ok({ items: [] }), ok(pagina([], "")), ok(pagina([], 5)),
    ok(pagina([dto(1, { id_arriendo: 99 })])),
    ok(pagina([dto(1, { titulo: "" })])), ok(pagina([dto(1, { titulo: largo })])),
    ok(pagina([dto(1, { estado: "Cancelada" })])), ok(pagina([dto(1, { estado: undefined })])),
    ok(pagina([dto(0)])), ok(pagina([dto(1.5)])), ok(pagina([dto("1")])),
    ok(pagina([dto(1, { id_asignado: "12" })])), ok(pagina([dto(1, { id_asignado: 0 })])),
    ok(pagina([dto(1, { descripcion: 5 })])), ok(pagina([dto(1, { descripcion: "y".repeat(1001) })])),
    ok(pagina([dto(1, { fecha_creacion: "ayer" })])), ok(pagina([dto(1, { id_creador: -1 })])),
    ok(pagina([null])),
  ];
  for (const respuesta of casos) {
    const r = await servicio.listarTareas(ARRIENDO, {}, transporte(respuesta).enviar);
    assert.equal(r.exito, false, JSON.stringify(respuesta.datos));
    assert.equal(r.codigo, "respuesta_invalida");
  }
});

test("id_creador y fecha_creacion son opcionales para el movil, y un asignado null es una tarea sin asignar", async () => {
  const fila = { id_tarea: 3, id_arriendo: ARRIENDO, titulo: "Sacar basura", estado: "Pendiente", id_asignado: null };
  const r = await servicio.listarTareas(ARRIENDO, {}, transporte(ok(pagina([fila]))).enviar);
  assert.equal(r.exito, true);
  assert.equal(r.datos.tareas[0].idCreador, null);
  assert.equal(r.datos.tareas[0].idAsignado, null);
});

test("los errores de la API se entregan tal cual (403 sigue siendo sin_permiso)", async () => {
  const r = await servicio.listarTareas(ARRIENDO, {}, transporte(fallo("sin_permiso", 403)).enviar);
  assert.equal(r.exito, false);
  assert.equal(r.codigo, "sin_permiso");
});

test("crear envia solo titulo, y descripcion e id_asignado solo si existen; recorta los bordes", async () => {
  const t = transporte(ok(dto(5, { titulo: "Aseo" }), 201), ok(dto(6, { titulo: "Aseo", descripcion: "Baño", id_asignado: 12 }), 201), ok(dto(7), 200));
  await servicio.crearTarea(ARRIENDO, { titulo: "  Aseo  ", descripcion: "   " }, t.enviar);
  await servicio.crearTarea(ARRIENDO, { titulo: "Aseo", descripcion: " Baño ", idAsignado: 12 }, t.enviar);
  const r = await servicio.crearTarea(ARRIENDO, { titulo: "Aseo", idAsignado: null }, t.enviar);
  assert.equal(r.exito, true, "200 de un envio ya procesado tambien es la tarea guardada");
  assert.deepEqual(t.llamadas.map((l) => [l.ruta, l.opciones.metodo]), Array(3).fill(["/api/arriendos/7/tareas", "POST"]));
  assert.deepEqual(plano(t.llamadas.map((l) => l.opciones.cuerpo)), [
    { titulo: "Aseo" },
    { titulo: "Aseo", descripcion: "Baño", id_asignado: 12 },
    { titulo: "Aseo" },
  ]);
  for (const l of t.llamadas) {
    for (const prohibido of ["fecha_limite", "fecha", "estado", "id_creador"]) assert.equal(prohibido in l.opciones.cuerpo, false);
  }
});

test("crear valida antes de enviar: titulo 1-120, descripcion <= 1000 y asignado entero positivo", async () => {
  const t = transporte();
  const invalidos = [
    { titulo: "" }, { titulo: "   " }, { titulo: "x".repeat(121) }, { titulo: 5 },
    { titulo: "ok", descripcion: "y".repeat(1001) }, { titulo: "ok", idAsignado: 0 }, { titulo: "ok", idAsignado: 1.5 },
  ];
  for (const datos of invalidos) {
    const r = await servicio.crearTarea(ARRIENDO, datos, t.enviar);
    assert.equal(r.codigo, "peticion_invalida", JSON.stringify(datos));
  }
  assert.equal((await servicio.crearTarea(0, { titulo: "ok" }, t.enviar)).codigo, "peticion_invalida");
  assert.equal(t.llamadas.length, 0);
  assert.equal(normalizarTituloTarea("x".repeat(120)), "x".repeat(120));
  assert.equal(normalizarDescripcionTarea("y".repeat(1000)), "y".repeat(1000));
});

test("crear rechaza respuestas que no son la tarea pedida (otro arriendo, 204, forma incorrecta)", async () => {
  for (const respuesta of [ok(dto(5, { id_arriendo: 9 }), 201), ok(null, 204), ok({ id_tarea: 5 }, 201), ok(dto(5), 202)]) {
    const r = await servicio.crearTarea(ARRIENDO, { titulo: "Aseo" }, transporte(respuesta).enviar);
    assert.equal(r.codigo, "respuesta_invalida");
  }
});

test("asignar envia solo id_asignado a PATCH /api/tareas/{id}", async () => {
  const t = transporte(ok(dto(9, { id_asignado: 3 })));
  const r = await servicio.asignarTarea(ARRIENDO, 9, 3, t.enviar);
  assert.equal(r.exito, true);
  assert.equal(r.datos.idAsignado, 3);
  assert.deepEqual(plano(t.llamadas), [{ ruta: "/api/tareas/9", opciones: { metodo: "PATCH", cuerpo: { id_asignado: 3 } } }]);

  const sin = transporte();
  for (const [tarea, asignado] of [[0, 3], [9, 0], [9, 2.5]]) {
    assert.equal((await servicio.asignarTarea(ARRIENDO, tarea, asignado, sin.enviar)).codigo, "peticion_invalida");
  }
  assert.equal(sin.llamadas.length, 0);
});

test("completar envia solo {estado: Completada} y exige que la respuesta confirme la tarea completada", async () => {
  const t = transporte(ok(dto(9, { estado: "Completada", id_asignado: 7 })));
  const r = await servicio.completarTarea(ARRIENDO, 9, t.enviar);
  assert.equal(r.exito, true);
  assert.deepEqual(plano(t.llamadas), [{ ruta: "/api/tareas/9/estado", opciones: { metodo: "PATCH", cuerpo: { estado: "Completada" } } }]);

  for (const respuesta of [ok(dto(9, { estado: "Pendiente" })), ok(dto(10, { estado: "Completada" })), ok(null, 204)]) {
    const mala = await servicio.completarTarea(ARRIENDO, 9, transporte(respuesta).enviar);
    assert.equal(mala.codigo, "respuesta_invalida");
  }
  assert.equal((await servicio.completarTarea(ARRIENDO, 0, transporte().enviar)).codigo, "peticion_invalida");
});

test("los servicios atados a la cuenta agregan identidadEsperada a cada peticion", async () => {
  const t = transporte(ok(pagina([])), ok(dto(1), 201), ok(dto(1, { id_asignado: 2 })), ok(dto(1, { estado: "Completada" })));
  const s = servicio.crearServiciosTareas("identidad-1", t.enviar);
  await s.listarTareas(ARRIENDO);
  await s.crearTarea(ARRIENDO, { titulo: "a" });
  await s.asignarTarea(ARRIENDO, 1, 2);
  await s.completarTarea(ARRIENDO, 1);
  assert.equal(t.llamadas.length, 4);
  assert.ok(t.llamadas.every((l) => l.opciones.identidadEsperada === "identidad-1"));
});

// --- controlador --------------------------------------------------------------

const tarea = (id, cambios = {}) => ({
  idTarea: id, idArriendo: ARRIENDO, titulo: `Tarea ${id}`, descripcion: null, idAsignado: null,
  estado: "Pendiente", idCreador: 11, fechaCreacion: null, ...cambios,
});
const pag = (tareas, siguienteCursor = null) => ({ tareas, siguienteCursor });
const esperar = () => new Promise((r) => setTimeout(r, 0));
function diferido() {
  let resolver;
  const promesa = new Promise((r) => { resolver = r; });
  return { promesa, resolver };
}

/** Servicios simulados: cada metodo toma la siguiente respuesta de su cola (o una promesa) y registra la llamada. */
function servicios(colas = {}) {
  const llamadas = { listarTareas: [], crearTarea: [], asignarTarea: [], completarTarea: [], obtenerMiIdUsuario: [] };
  // La relectura tras cada mutacion (ficha D03) repite la ultima lista entregada si no hay otra preparada.
  let ultimaLista = null;
  const metodo = (nombre) => async (...args) => {
    llamadas[nombre].push(args);
    const cola = colas[nombre];
    if (nombre === "listarTareas" && (!cola || cola.length === 0) && ultimaLista !== null) return ultimaLista;
    assert.ok(cola && cola.length > 0, `Sin respuesta preparada para ${nombre}`);
    const respuesta = cola.shift();
    if (nombre === "listarTareas") ultimaLista = respuesta;
    return respuesta;
  };
  return {
    llamadas,
    servicios: Object.fromEntries(Object.keys(llamadas).map((n) => [n, metodo(n)])),
  };
}
const yo = () => ok(String(YO));

async function listo(colas = {}, opciones = {}) {
  const s = servicios({ obtenerMiIdUsuario: [yo()], ...colas });
  const c = crearControladorTareas({ idArriendo: ARRIENDO, servicios: s.servicios, ...opciones });
  await c.iniciar();
  return { c, s };
}
const ids = (c) => plano(c.obtenerEstado().tareas.map((t) => t.idTarea));

test("carga inicial: pendientes primero, luego por id; resuelve mi usuario y guarda el cursor", async () => {
  const { c, s } = await listo({ listarTareas: [ok(pag([tarea(3, { estado: "Completada" }), tarea(2), tarea(1, { estado: "Completada" }), tarea(4)], "sig"))] });
  const e = c.obtenerEstado();
  assert.equal(e.fase, "listo");
  assert.deepEqual(ids(c), [2, 4, 1, 3]);
  assert.equal(e.cursorSiguiente, "sig");
  assert.equal(e.miIdUsuario, YO);
  assert.deepEqual(plano(s.llamadas.listarTareas[0]), [ARRIENDO, { filtro: "Todas", limite: 20 }]);
});

test("403 en la primera carga = sin acceso, sin dejar tareas; 404, 503 o red = error que se puede reintentar", async () => {
  const sinAcceso = await listo({ listarTareas: [fallo("sin_permiso", 403)] });
  assert.equal(sinAcceso.c.obtenerEstado().fase, "sin_acceso");
  assert.deepEqual(ids(sinAcceso.c), []);

  for (const f of [fallo("http", 404), fallo("http", 503), fallo("red")]) {
    const { c, s } = await listo({ listarTareas: [f, ok(pag([tarea(1)]))] });
    assert.equal(c.obtenerEstado().fase, "error");
    assert.equal(c.obtenerEstado().error.codigo, f.codigo);
    await c.iniciar();
    assert.equal(c.obtenerEstado().fase, "listo");
    assert.equal(s.llamadas.listarTareas.length, 2);
  }
});

test("si el perfil falla las tareas igual se ven; no se sabe cuales son mias y se reintenta al actualizar", async () => {
  const s = servicios({ obtenerMiIdUsuario: [fallo("http", 503), ok(String(YO))], listarTareas: [ok(pag([tarea(1)])), ok(pag([tarea(1)]))] });
  const c = crearControladorTareas({ idArriendo: ARRIENDO, servicios: s.servicios });
  await c.iniciar();
  assert.equal(c.obtenerEstado().fase, "listo");
  assert.equal(c.obtenerEstado().miIdUsuario, null);
  await c.actualizar();
  assert.equal(c.obtenerEstado().miIdUsuario, YO);
});

test("un perfil sin id_usuario deja miIdUsuario en null (la pantalla usa es_yo si existe) y no se vuelve a pedir", async () => {
  const s = servicios({ obtenerMiIdUsuario: [ok(null)], listarTareas: [ok(pag([])), ok(pag([]))] });
  const c = crearControladorTareas({ idArriendo: ARRIENDO, servicios: s.servicios });
  await c.iniciar();
  await c.actualizar();
  assert.equal(c.obtenerEstado().miIdUsuario, null);
  assert.equal(s.llamadas.obtenerMiIdUsuario.length, 1);
});

test("cargar mas agrega la pagina siguiente con el cursor, sin repetir tareas ni pedir dos veces a la vez", async () => {
  const d = diferido();
  const { c, s } = await listo({ listarTareas: [ok(pag([tarea(1), tarea(2)], "p2")), d.promesa] });
  const primera = c.cargarMas();
  const segunda = c.cargarMas();
  assert.equal(c.obtenerEstado().cargandoMas, true);
  d.resolver(ok(pag([tarea(2), tarea(3)], null)));
  await Promise.all([primera, segunda]);
  assert.equal(s.llamadas.listarTareas.length, 2, "una sola peticion de la pagina siguiente");
  assert.deepEqual(plano(s.llamadas.listarTareas[1]), [ARRIENDO, { filtro: "Todas", cursor: "p2", limite: 20 }]);
  assert.deepEqual(ids(c), [1, 2, 3]);
  assert.equal(c.obtenerEstado().cursorSiguiente, null);
  await c.cargarMas();
  assert.equal(s.llamadas.listarTareas.length, 2, "sin cursor no hay mas que pedir");
});

test("si falla la pagina siguiente se conservan las tareas ya cargadas y se puede reintentar", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1)], "p2")), fallo("red"), ok(pag([tarea(2)], null))] });
  await c.cargarMas();
  assert.deepEqual(ids(c), [1]);
  assert.equal(c.obtenerEstado().errorMas.codigo, "red");
  assert.equal(c.obtenerEstado().cursorSiguiente, "p2");
  await c.cargarMas();
  assert.deepEqual(ids(c), [1, 2]);
  assert.equal(c.obtenerEstado().errorMas, null);
});

test("perder el acceso en la pagina siguiente borra todo lo privado", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1)], "p2")), fallo("sin_permiso", 403)] });
  await c.cargarMas();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  assert.deepEqual(ids(c), []);
  assert.equal(c.obtenerEstado().miIdUsuario, null);
});

test("cambiar de filtro reinicia la lista y el cursor, envia el estado y descarta la respuesta del filtro anterior", async () => {
  const lenta = diferido();
  const { c, s } = await listo({ listarTareas: [ok(pag([tarea(1), tarea(2, { estado: "Completada" })], "viejo")), lenta.promesa, ok(pag([tarea(2, { estado: "Completada" })], null))] });
  const aPendientes = c.cambiarFiltro("Pendiente");
  assert.deepEqual(ids(c), [], "la lista anterior ya no se muestra con otro filtro");
  assert.equal(c.obtenerEstado().cursorSiguiente, null);
  const aCompletadas = c.cambiarFiltro("Completada");
  await aCompletadas;
  lenta.resolver(ok(pag([tarea(1)], "otro")));
  await aPendientes;
  const e = c.obtenerEstado();
  assert.equal(e.filtro, "Completada");
  assert.deepEqual(ids(c), [2]);
  assert.equal(e.cursorSiguiente, null);
  assert.equal(e.fase, "listo");
  assert.deepEqual(s.llamadas.listarTareas.map((l) => l[1].filtro), ["Todas", "Pendiente", "Completada"]);
  assert.ok(s.llamadas.listarTareas.every((l) => l[1].cursor === undefined), "nunca se reutiliza el cursor de otro filtro");
  await c.cambiarFiltro("Completada");
  assert.equal(s.llamadas.listarTareas.length, 3, "el mismo filtro no vuelve a pedir");
});

test("actualizar reemplaza la lista; si falla conserva lo cargado con aviso; si da 403 se pierde el acceso", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1), tarea(2)])), ok(pag([tarea(2, { estado: "Completada" }), tarea(3)])), fallo("http", 503), fallo("sin_permiso", 403)] });
  await c.actualizar();
  assert.deepEqual(ids(c), [3, 2]);
  await c.actualizar();
  assert.deepEqual(ids(c), [3, 2]);
  assert.equal(c.obtenerEstado().errorActualizacion.estadoHttp, 503);
  assert.equal(c.obtenerEstado().actualizando, false);
  await c.actualizar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  assert.deepEqual(ids(c), []);
});

test("con la lista abierta, un 404 al actualizar tambien es acceso perdido (arriendo ya no es tuyo)", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1)])), fallo("http", 404)] });
  await c.actualizar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
});

test("crear agrega la tarea Pendiente; con el filtro Completadas no aparece en la lista", async () => {
  const { c, s } = await listo({ listarTareas: [ok(pag([tarea(1)]))], crearTarea: [ok(tarea(2, { titulo: "Aseo" }))] });
  const r = await c.crear({ titulo: "Aseo", idAsignado: 12 });
  assert.deepEqual(plano(r), { aceptado: true });
  assert.deepEqual(ids(c), [1, 2]);
  assert.deepEqual(plano(s.llamadas.crearTarea[0]), [ARRIENDO, { titulo: "Aseo", idAsignado: 12 }]);
  assert.equal(c.obtenerEstado().creando, false);

  const completadas = await listo({ listarTareas: [ok(pag([tarea(1, { estado: "Completada" })])), ok(pag([tarea(1, { estado: "Completada" })]))], crearTarea: [ok(tarea(2))] });
  await completadas.c.cambiarFiltro("Completada");
  await completadas.c.crear({ titulo: "x" });
  assert.deepEqual(ids(completadas.c), [1]);
});

test("crear impide el doble envio mientras la peticion esta en curso", async () => {
  const d = diferido();
  const { c, s } = await listo({ listarTareas: [ok(pag([]))], crearTarea: [d.promesa] });
  const primera = c.crear({ titulo: "Aseo" });
  assert.equal(c.obtenerEstado().creando, true);
  const segunda = await c.crear({ titulo: "Aseo" });
  assert.equal(segunda.aceptado, false);
  assert.equal(segunda.motivo, "ocupado");
  d.resolver(ok(tarea(5)));
  assert.equal((await primera).aceptado, true);
  assert.equal(s.llamadas.crearTarea.length, 1);
  assert.deepEqual(ids(c), [5]);
});

test("crear con datos invalidos o con error devuelve un mensaje y no toca la lista", async () => {
  const invalido = { exito: false, codigo: "peticion_invalida", error: "El título debe tener entre 1 y 120 caracteres." };
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1)]))], crearTarea: [invalido, fallo("http", 422), fallo("red")] });
  const a = await c.crear({ titulo: "" });
  assert.deepEqual(plano(a), { aceptado: false, motivo: "invalido", mensaje: invalido.error });
  const b = await c.crear({ titulo: "x", idAsignado: 99 });
  assert.equal(b.aceptado, false);
  assert.equal(b.motivo, "error");
  assert.match(b.mensaje, /Revisa los datos/);
  const red = await c.crear({ titulo: "x" });
  assert.equal(red.mensaje, "fallo red");
  assert.deepEqual(ids(c), [1]);
  assert.equal(c.obtenerEstado().creando, false);
});

test("un 403 al crear relee la lista: si tambien da 403 se perdio el acceso; si no, se mantiene la lista", async () => {
  const perdido = await listo({ listarTareas: [ok(pag([tarea(1)])), fallo("sin_permiso", 403)], crearTarea: [fallo("sin_permiso", 403)] });
  const r = await perdido.c.crear({ titulo: "x" });
  await esperar();
  assert.equal(r.aceptado, false);
  assert.equal(perdido.c.obtenerEstado().fase, "sin_acceso");
  assert.deepEqual(ids(perdido.c), []);

  const sigue = await listo({ listarTareas: [ok(pag([tarea(1)])), ok(pag([tarea(1)]))], crearTarea: [fallo("sin_permiso", 403)] });
  await sigue.c.crear({ titulo: "x" });
  await esperar();
  assert.equal(sigue.c.obtenerEstado().fase, "listo");
  assert.deepEqual(ids(sigue.c), [1]);
});

test("completar actualiza la tarea; con el filtro Pendientes sale de la lista; una Completada no se vuelve a enviar", async () => {
  const { c, s } = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: YO }), tarea(2)]))], completarTarea: [ok(tarea(1, { idAsignado: YO, estado: "Completada" }))] });
  await c.completar(1);
  assert.deepEqual(plano(c.obtenerEstado().tareas.map((t) => [t.idTarea, t.estado])), [[2, "Pendiente"], [1, "Completada"]]);
  assert.deepEqual(plano(c.obtenerEstado().operaciones), {});
  assert.deepEqual(plano(s.llamadas.completarTarea[0]), [ARRIENDO, 1]);
  await c.completar(1);
  assert.equal(s.llamadas.completarTarea.length, 1, "no existe reabrir ni completar dos veces");

  const filtrada = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: YO })])), ok(pag([tarea(1, { idAsignado: YO })]))], completarTarea: [ok(tarea(1, { idAsignado: YO, estado: "Completada" }))] });
  await filtrada.c.cambiarFiltro("Pendiente");
  await filtrada.c.completar(1);
  assert.deepEqual(ids(filtrada.c), []);
});

test("completar no se envia dos veces mientras la operacion esta en curso", async () => {
  const d = diferido();
  const { c, s } = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: YO })]))], completarTarea: [d.promesa] });
  const a = c.completar(1);
  assert.equal(c.obtenerEstado().operaciones[1], "completando");
  await c.completar(1);
  d.resolver(ok(tarea(1, { idAsignado: YO, estado: "Completada" })));
  await a;
  assert.equal(s.llamadas.completarTarea.length, 1);
});

test("un 403 al completar explica que solo lo hace el asignado y relee: no pierde el acceso si la lista responde bien", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: 12 })])), ok(pag([tarea(1, { idAsignado: 12 })]))], completarTarea: [fallo("sin_permiso", 403)] });
  await c.completar(1);
  await esperar();
  const e = c.obtenerEstado();
  assert.equal(e.fase, "listo");
  assert.match(e.erroresTarea[1], /Solo quien tiene asignada/);
  assert.equal(e.tareas[0].estado, "Pendiente");
  assert.deepEqual(plano(e.operaciones), {});
  c.descartarError(1);
  assert.deepEqual(plano(c.obtenerEstado().erroresTarea), {});
});

test("un 403 al completar cuando el retiro ya ocurrio (la lista tambien da 403) borra todo", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: YO })])), fallo("sin_permiso", 403)], completarTarea: [fallo("sin_permiso", 403)] });
  await c.completar(1);
  await esperar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  assert.deepEqual(ids(c), []);
  assert.deepEqual(plano(c.obtenerEstado().erroresTarea), {});
});

test("409 o 404 al completar o asignar avisan que la tarea cambio y actualizan; otros fallos conservan la tarea", async () => {
  const { c, s } = await listo({
    listarTareas: [ok(pag([tarea(1, { idAsignado: YO })])), ok(pag([tarea(1, { idAsignado: 12 })]))],
    completarTarea: [fallo("http", 409), fallo("red")],
  });
  await c.completar(1);
  await esperar();
  assert.match(c.obtenerEstado().erroresTarea[1], /cambió/);
  assert.equal(c.obtenerEstado().tareas[0].idAsignado, 12, "la relectura trae la asignacion real");
  assert.equal(s.llamadas.listarTareas.length, 2);

  await c.completar(1);
  assert.equal(c.obtenerEstado().erroresTarea[1], "fallo red");
  assert.equal(s.llamadas.listarTareas.length, 2, "un fallo de red no relee");
  assert.equal(c.obtenerEstado().tareas[0].estado, "Pendiente");
});

test("asignar y reasignar: actualiza la tarea (tambien una que quedo sin asignar), ignora la misma persona y no toca las Completadas", async () => {
  const { c, s } = await listo({
    listarTareas: [
      ok(pag([tarea(1), tarea(2, { idAsignado: 12 }), tarea(3, { estado: "Completada", idAsignado: 12 })])),
      ok(pag([tarea(1, { idAsignado: 13 }), tarea(2, { idAsignado: 12 }), tarea(3, { estado: "Completada", idAsignado: 12 })])),
      ok(pag([tarea(1, { idAsignado: 13 }), tarea(2, { idAsignado: 13 }), tarea(3, { estado: "Completada", idAsignado: 12 })])),
    ],
    asignarTarea: [ok(tarea(1, { idAsignado: 13 })), ok(tarea(2, { idAsignado: 13 })), fallo("http", 422)],
  });
  await c.asignar(1, 13);
  await esperar();
  await c.asignar(2, 13);
  await esperar();
  await c.asignar(2, 13);
  await c.asignar(3, 13);
  assert.equal(s.llamadas.asignarTarea.length, 2);
  assert.deepEqual(plano(s.llamadas.asignarTarea), [[ARRIENDO, 1, 13], [ARRIENDO, 2, 13]]);
  assert.deepEqual(plano(c.obtenerEstado().tareas.filter((t) => t.estado === "Pendiente").map((t) => t.idAsignado)), [13, 13]);
  assert.equal(c.obtenerEstado().tareas.find((t) => t.idTarea === 3).idAsignado, 12);
});

test("tras crear, completar o asignar se relee la lista (ficha D03) sin mostrar «actualizando» y sin pisar el resultado con una relectura fallida", async () => {
  const servidor = [tarea(1, { idAsignado: YO }), tarea(2)];
  const { c, s } = await listo({
    listarTareas: [
      ok(pag(servidor)),
      ok(pag([...servidor, tarea(3, { titulo: "Nueva" })])),
      ok(pag([tarea(1, { idAsignado: YO, estado: "Completada" }), tarea(2), tarea(3, { titulo: "Nueva" })])),
      ok(pag([tarea(1, { idAsignado: YO, estado: "Completada" }), tarea(2, { idAsignado: 12 }), tarea(3, { titulo: "Nueva" })])),
    ],
    crearTarea: [ok(tarea(3, { titulo: "Nueva" }))],
    completarTarea: [ok(tarea(1, { idAsignado: YO, estado: "Completada" }))],
    asignarTarea: [ok(tarea(2, { idAsignado: 12 }))],
  });
  const vistas = [];
  c.suscribir(() => vistas.push(c.obtenerEstado().actualizando));
  await c.crear({ titulo: "Nueva" });
  await esperar();
  assert.equal(s.llamadas.listarTareas.length, 2);
  await c.completar(1);
  await esperar();
  assert.equal(s.llamadas.listarTareas.length, 3);
  await c.asignar(2, 12);
  await esperar();
  assert.equal(s.llamadas.listarTareas.length, 4);
  assert.deepEqual(plano(c.obtenerEstado().tareas.map((t) => [t.idTarea, t.estado, t.idAsignado])), [[2, "Pendiente", 12], [3, "Pendiente", null], [1, "Completada", YO]]);
  assert.ok(vistas.every((v) => v === false), "la relectura tras una mutacion no enciende el indicador");
  assert.equal(c.obtenerEstado().errorActualizacion, null);
});

test("si la relectura posterior a una mutacion falla, la tarea ya aplicada se conserva y no aparece un aviso", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1)])), fallo("http", 503)], crearTarea: [ok(tarea(2))] });
  await c.crear({ titulo: "x" });
  await esperar();
  assert.deepEqual(ids(c), [1, 2]);
  assert.equal(c.obtenerEstado().errorActualizacion, null);
});

test("asignar a alguien que ya no es integrante (422) explica el problema y relee", async () => {
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1)])), ok(pag([tarea(1)]))], asignarTarea: [fallo("http", 422)] });
  await c.asignar(1, 99);
  await esperar();
  assert.match(c.obtenerEstado().erroresTarea[1], /Revisa los datos/);
  assert.equal(c.obtenerEstado().tareas[0].idAsignado, null);
});

test("una respuesta tardia de otra cuenta o de una pantalla cerrada se descarta", async () => {
  const lenta = diferido();
  const s = servicios({ obtenerMiIdUsuario: [yo()], listarTareas: [lenta.promesa] });
  const c = crearControladorTareas({ idArriendo: ARRIENDO, servicios: s.servicios });
  const carga = c.iniciar();
  c.desactivar();
  lenta.resolver(ok(pag([tarea(1)])));
  await carga;
  assert.equal(c.obtenerEstado().fase, "cargando");
  assert.deepEqual(ids(c), []);

  const d = diferido();
  const { c: c2 } = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: YO })]))], completarTarea: [d.promesa] });
  const op = c2.completar(1);
  c2.desactivar();
  d.resolver(ok(tarea(1, { idAsignado: YO, estado: "Completada" })));
  await op;
  assert.equal(c2.obtenerEstado().tareas[0].estado, "Pendiente");
});

test("si se pierde el acceso mientras una operacion esta en vuelo, su respuesta no vuelve a poner la tarea en memoria", async () => {
  const d = diferido();
  const { c } = await listo({ listarTareas: [ok(pag([tarea(1, { idAsignado: YO })])), fallo("sin_permiso", 403)], completarTarea: [d.promesa] });
  const op = c.completar(1);
  await c.actualizar();
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
  d.resolver(ok(tarea(1, { idAsignado: YO, estado: "Completada" })));
  await op;
  assert.deepEqual(ids(c), []);
  assert.equal(c.obtenerEstado().fase, "sin_acceso");
});

test("al enfocar: primera carga; despues, actualiza sin vaciar la pantalla", async () => {
  const s = servicios({ obtenerMiIdUsuario: [yo()], listarTareas: [ok(pag([tarea(1)])), ok(pag([tarea(1), tarea(2)]))] });
  const c = crearControladorTareas({ idArriendo: ARRIENDO, servicios: s.servicios });
  await c.alEnfocar();
  assert.deepEqual(ids(c), [1]);
  const vistas = [];
  c.suscribir(() => vistas.push(c.obtenerEstado().fase));
  await c.alEnfocar();
  assert.deepEqual(ids(c), [1, 2]);
  assert.ok(vistas.every((fase) => fase === "listo"), "no vuelve a mostrar «cargando»");
});

test("funciones puras: orden estable y fusion por id", () => {
  assert.deepEqual(plano(ordenarTareas([tarea(5, { estado: "Completada" }), tarea(3), tarea(1, { estado: "Completada" }), tarea(2)]).map((t) => t.idTarea)), [2, 3, 1, 5]);
  assert.deepEqual(plano(fusionarTareas([tarea(1), tarea(2)], [tarea(2, { estado: "Completada" }), tarea(3)]).map((t) => [t.idTarea, t.estado])), [[1, "Pendiente"], [3, "Pendiente"], [2, "Completada"]]);
});

// --- pantalla -----------------------------------------------------------------

const persona = (id, nombre, extra = {}) => ({ idUsuario: id, nombre, fotoUrl: null, esResponsable: false, esPropio: false, ...extra });
const INTEGRANTES = [persona(7, "Tomás Fuentes"), persona(11, "Camila Rojas"), persona(12, "Valentina Díaz")];
const acciones = Object.fromEntries(
  ["onReintentar", "onActualizar", "onCargarMas", "onCambiarFiltro", "onCompletar", "onAsignar", "onCrear", "onDescartarError", "onVolver"]
    .map((n) => [n, () => {}]),
);
const estadoBase = (cambios = {}) => ({ ...ESTADO_TAREAS_INICIAL, fase: "listo", miIdUsuario: YO, ...cambios });
function pantalla(estado, props = {}) {
  return renderToStaticMarkup(React.createElement(ContenidoTareas, { estado, integrantes: INTEGRANTES, miIdUsuario: YO, ...acciones, ...props }));
}
const botones = (html, texto) => (html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${texto}`, "g")) ?? []).length;

test("cargando, error con Reintentar y sin acceso son pantallas distintas y no muestran tareas", () => {
  assert.match(pantalla({ ...ESTADO_TAREAS_INICIAL, fase: "cargando" }), /Cargando tareas/);
  const error = pantalla({ ...ESTADO_TAREAS_INICIAL, fase: "error", error: fallo("http", 503) });
  assert.match(error, /No pudimos cargar las tareas/);
  assert.match(error, /Reintentar/);
  const sinAcceso = pantalla({ ...ESTADO_TAREAS_INICIAL, fase: "sin_acceso" });
  assert.match(sinAcceso, /Ya no tienes acceso a estas tareas/);
  assert.doesNotMatch(sinAcceso, /Nueva tarea|Tarea \d/);
});

test("la lista muestra quien tiene cada tarea: «Tú», el nombre, «Sin asignar» o «Integrante» si no esta en la lista", () => {
  const html = pantalla(estadoBase({ tareas: [
    tarea(1, { titulo: "Aseo cocina", idAsignado: YO }),
    tarea(2, { titulo: "Sacar basura", idAsignado: 11 }),
    tarea(3, { titulo: "Comprar pan" }),
    tarea(4, { titulo: "Regar plantas", idAsignado: 99 }),
  ] }));
  for (const texto of ["Aseo cocina", "Sacar basura", "Comprar pan", "Regar plantas", "Tú", "Camila Rojas", "Sin asignar", "Integrante"]) assert.match(html, new RegExp(texto));
  assert.doesNotMatch(html, /Persona|Ana Soto|Matías/, "ningun dato de demostracion");
});

test("solo el asignado ve «Marcar como completada»; una Completada no ofrece ninguna accion", () => {
  const html = pantalla(estadoBase({ tareas: [
    tarea(1, { idAsignado: YO }), tarea(2, { idAsignado: 11 }), tarea(3), tarea(4, { idAsignado: YO, estado: "Completada" }),
  ] }));
  assert.equal(botones(html, "Marcar como completada"), 1);
  assert.equal(botones(html, "Reasignar"), 2, "Pendientes con asignado");
  assert.equal(botones(html, "Asignar"), 1, "la pendiente sin asignado");
  assert.match(html, /Completada/);
});

test("no existen acciones fuera del contrato: borrar, editar, reabrir ni fecha limite", () => {
  const html = pantalla(estadoBase({ tareas: [tarea(1, { idAsignado: YO }), tarea(2, { estado: "Completada" })] }));
  assert.doesNotMatch(html, /Eliminar|Borrar|Editar|Reabrir|Fecha|Vence|Recordatorio/i);
});

test("sin lista de integrantes no se puede asignar ni se inventan nombres, y se explica", () => {
  const html = pantalla(estadoBase({ tareas: [tarea(1, { idAsignado: 11 }), tarea(2)] }), { integrantes: null });
  assert.match(html, /lista de integrantes todavía no está disponible/);
  assert.equal(botones(html, "Reasignar") + botones(html, "Asignar"), 0);
  assert.doesNotMatch(html, /Camila|Tomás|Valentina/);
});

test("si no se conoce mi usuario no se ofrece completar y se avisa por que", () => {
  const html = pantalla(estadoBase({ miIdUsuario: null, tareas: [tarea(1, { idAsignado: 7 })] }), { miIdUsuario: null });
  assert.match(html, /No pudimos identificar tu usuario/);
  assert.equal(botones(html, "Marcar como completada"), 0);
});

test("estado vacio por filtro, y el aviso de actualizacion conserva las tareas con Reintentar", () => {
  assert.match(pantalla(estadoBase()), /Todavía no hay tareas\. Crea la primera/);
  assert.match(pantalla(estadoBase({ filtro: "Pendiente" })), /No hay tareas pendientes/);
  assert.match(pantalla(estadoBase({ filtro: "Completada" })), /Todavía no hay tareas completadas/);

  const html = pantalla(estadoBase({ tareas: [tarea(1, { titulo: "Aseo" })], errorActualizacion: fallo("http", 503) }));
  assert.match(html, /No pudimos actualizar las tareas/);
  assert.match(html, /Aseo/);
});

test("paginacion visible: «Cargar más tareas» solo si hay cursor; el error de la pagina siguiente conserva las filas", () => {
  assert.match(pantalla(estadoBase({ tareas: [tarea(1)], cursorSiguiente: "p2" })), /Cargar más tareas/);
  assert.doesNotMatch(pantalla(estadoBase({ tareas: [tarea(1)] })), /Cargar más tareas/);
  const conError = pantalla(estadoBase({ tareas: [tarea(1, { titulo: "Aseo" })], cursorSiguiente: "p2", errorMas: fallo("red") }));
  assert.match(conError, /No pudimos cargar más tareas/);
  assert.match(conError, /Aseo/);
  assert.doesNotMatch(pantalla(estadoBase({ tareas: [tarea(1)], cursorSiguiente: "p2", cargandoMas: true })), /Cargar más tareas/);
});

test("operaciones en curso muestran «Guardando…» y bloquean los botones; el error de una tarea se ve en su fila", () => {
  const html = pantalla(estadoBase({
    tareas: [tarea(1, { idAsignado: YO }), tarea(2)],
    operaciones: { 1: "completando", 2: "asignando" },
    erroresTarea: { 2: "No pudimos asignar la tarea. Inténtalo otra vez." },
  }));
  assert.equal((html.match(/Guardando…/g) ?? []).length, 2, "completar y asignar en curso");
  assert.match(html, /No pudimos asignar la tarea/);
  assert.equal((html.match(/<button[^>]*disabled=""/g) ?? []).length >= 3, true);
});

test("el servicio lee id_usuario_actual de la página real del backend (E06) y rechaza uno mal formado", async () => {
  const { listarTareas } = servicio;
  const fila = { id_tarea: 1, id_arriendo: 5, titulo: "Aseo", descripcion: null, estado: "Pendiente", id_creador: 2, id_asignado: 3, fecha_creacion: "2026-11-26T23:10:29-03:00" };
  const ok = (datos) => async () => ({ exito: true, datos, estadoHttp: 200 });
  const buena = await listarTareas(5, {}, ok({ items: [fila], siguiente_cursor: null, id_usuario_actual: 3 }));
  assert.equal(buena.datos.idUsuarioActual, 3);
  const sin = await listarTareas(5, {}, ok({ items: [fila], siguiente_cursor: null }));
  assert.equal(sin.datos.idUsuarioActual, null);
  const mala = await listarTareas(5, {}, ok({ items: [fila], siguiente_cursor: null, id_usuario_actual: "3" }));
  assert.equal(mala.exito, false);
});
