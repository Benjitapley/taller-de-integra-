import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const fuente = await readFile(new URL("../src/services/reportesService.ts", import.meta.url), "utf8");
const compilado = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const dto = { id_reporte: 7, tipo: "Usuario", id_usuario_reportado: 5, id_publicacion_reportada: null,
  categoria: "Otro", descripcion: "Caso", estado: "Pendiente", fecha: "2026-12-01T09:00:00Z" };
function preparar(respuesta) {
  const llamadas = [];
  const exports = {};
  runInNewContext(compilado, {
    exports,
    require(nombre) {
      assert.equal(nombre, "@/services/httpClient");
      return { solicitarJson: async (...args) => { llamadas.push(args); return respuesta; } };
    },
  });
  return { ...exports, llamadas };
}

test("cada objetivo produce exactamente un ID y recorta la descripción", () => {
  const servicio = preparar();
  for (const tipo of ["usuario", "publicacion"]) {
    const cuerpo = servicio.prepararReporte({ tipo, id: 5 }, "Otro", "  Caso  ");
    assert.deepEqual(Object.keys(cuerpo), ["id_" + tipo + "_objetivo", "categoria", "descripcion"]);
    assert.equal(cuerpo.descripcion, "Caso");
  }
});

test("datos inválidos no hacen peticiones, incluidos límites y objetivos", async () => {
  const servicio = preparar();
  for (const [objetivo, categoria, descripcion] of [
    [{ tipo: "usuario", id: 0 }, "Otro", "Caso"],
    [{ tipo: "usuario", id: 1.5 }, "Otro", "Caso"],
    [{ tipo: "desconocido", id: 1 }, "Otro", "Caso"],
    [{ tipo: "publicacion", id: 1 }, "Inventada", "Caso"],
    [{ tipo: "publicacion", id: 1 }, "Otro", "   "],
    [{ tipo: "publicacion", id: 1 }, "Otro", "a".repeat(1001)],
  ]) {
    assert.equal((await servicio.enviarReporte(objetivo, categoria, descripcion, "cuenta", "clave")).exito, false);
  }
  assert.equal(servicio.llamadas.length, 0);
  assert.ok(servicio.prepararReporte({ tipo: "usuario", id: 1 }, "Otro", "😀".repeat(1000)));
});

test("POST conserva identidad y clave de reintento, y excluye notas internas", async () => {
  const servicio = preparar({ exito: true, estadoHttp: 201, datos: { ...dto, nota: "Privada", gestor: 9 } });
  const objetivo = { tipo: "usuario", id: 5 };
  for (let intento = 0; intento < 2; intento++) {
    const resultado = await servicio.enviarReporte(objetivo, "Otro", "Caso", "cuenta-a", "reporte_123");
    assert.equal(resultado.datos.id, 7);
    assert.equal("nota" in resultado.datos, false);
    assert.equal("gestor" in resultado.datos, false);
  }
  const [ruta, opciones] = servicio.llamadas[0];
  assert.equal(ruta, "/api/reportes");
  assert.equal(opciones.identidadEsperada, "cuenta-a");
  assert.deepEqual(JSON.parse(JSON.stringify(opciones.cuerpo)), {id_usuario_reportado: 5, categoria: "Otro", descripcion: "Caso"});
  assert.equal(opciones.claveIdempotencia, servicio.llamadas[1][1].claveIdempotencia);
});

test("errores HTTP se preservan y respuestas de éxito inválidas no confirman creación", async () => {
  for (const estadoHttp of [401, 403, 404, 422, 503]) {
    const error = { exito: false, codigo: "http", estadoHttp, error: "Mensaje local" };
    const servicio = preparar(error);
    assert.equal(await servicio.enviarReporte({ tipo: "usuario", id: 5 }, "Otro", "Caso", "cuenta", "clave"), error);
    assert.equal(await servicio.consultarMisReportes("cuenta"), error);
  }
  for (const datos of [null, {}, { ...dto, estado: "Inventado" }, { ...dto, id_reporte: -1 }]) {
    assert.equal((await preparar({ exito: true, estadoHttp: 201, datos }).enviarReporte({ tipo: "usuario", id: 5 }, "Otro", "Caso", "cuenta", "clave")).codigo, "respuesta_invalida");
  }
});

test("paginación escapa el cursor y mantiene filtro e identidad", async () => {
  const servicio = preparar({ exito: true, datos: { items: [dto, { ...dto, id_reporte: 8, estado: "En_Revision", categoria: "Histórica" }], siguiente_cursor: "siguiente" } });
  const resultado = await servicio.consultarMisReportes("cuenta-b", "En_Revision", "a&b=1");
  assert.equal(resultado.datos.siguienteCursor, "siguiente");
  assert.equal(resultado.datos.items.length, 1);
  assert.equal(resultado.datos.items[0].id, 8);
  assert.equal(servicio.llamadas[0][0], "/api/reportes/mios?limite=20&estado=En_Revision&cursor=a%26b%3D1");
  assert.equal(servicio.llamadas[0][1].identidadEsperada, "cuenta-b");
});

test("publicación usa el campo de TI2 y solo confirma un 201 del mismo objetivo", async () => {
  const datos = { ...dto, tipo: "Publicacion", id_publicacion_reportada: 4, id_usuario_reportado: null };
  for (const [estadoHttp, id, exito] of [[201, 4, true], [201, 6, false], [200, 4, false]]) {
    const servicio = preparar({ exito: true, estadoHttp, datos: { ...datos, id_publicacion_reportada: id } });
    const resultado = await servicio.enviarReporte({ tipo: "publicacion", id: 4 }, "Otro", "Caso", "cuenta", "clave");
    assert.equal(resultado.exito, exito);
    assert.deepEqual(Object.keys(servicio.llamadas[0][1].cuerpo), ["id_publicacion_reportada", "categoria", "descripcion"]);
  }
});

test("una página sin coincidencias por tipo conserva el cursor para continuar buscando", async () => {
  const servicio = preparar({ exito: true, datos: { items: [dto], siguiente_cursor: "otra" } });
  const resultado = await servicio.consultarMisReportes("cuenta", "", null, "Publicacion");
  assert.equal(resultado.datos.items.length, 0);
  assert.equal(resultado.datos.siguienteCursor, "otra");
});

test("lista vacía es válida y la falta del formato acordado produce error", async () => {
  const vacia = await preparar({ exito: true, datos: { items: [], siguiente_cursor: null } }).consultarMisReportes("cuenta");
  assert.equal(vacia.exito, true);
  for (const datos of [null, [], {}, { items: [], siguiente_cursor: 3 }, { items: [{}], siguiente_cursor: null }]) {
    assert.equal((await preparar({ exito: true, datos }).consultarMisReportes("cuenta")).codigo, "respuesta_invalida");
  }
});
