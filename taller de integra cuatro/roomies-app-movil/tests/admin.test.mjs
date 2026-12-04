import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";

function cargar(ruta, modulos = {}) {
  const exports = {};
  const fuente = readFileSync(
    new URL("../src/" + ruta + ".ts", import.meta.url),
    "utf8",
  );
  runInNewContext(
    ts.transpileModule(fuente, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    { exports, URLSearchParams, require: (k) => modulos[k] },
  );
  return exports;
}
const dto = {
  id_reporte: 3,
  tipo: "Usuario",
  id_usuario_reportado: 7,
  id_publicacion_reportada: null,
  id_denunciante: 1,
  estado: "Pendiente",
  fecha: "2026-12-03",
  categoria: "Otro",
  descripcion: "Caso",
  historial: [],
};
function preparar(datos, estadoHttp = 200) {
  const llamadas = [];
  const http = {
    solicitarJson: async (...args) => {
      llamadas.push(args);
      return { datos, estadoHttp, exito: estadoHttp === 200, codigo: "error" };
    },
  };
  return {
    ...cargar("services/adminService", {
      zod: { z },
      "./httpClient": http,
      "./reportesService": cargar("services/reportesService", {
        "@/services/httpClient": http,
      }),
    }),
    llamadas,
  };
}
test("solo admite rol del proveedor y correo confirmado", () => {
  const { esAdministrador: f } = cargar("utils/esAdministrador");
  const user = {
    email_confirmed_at: "2026-12-03",
    app_metadata: { rol: "admin" },
  };
  assert.ok(f(user));
  for (const u of [
    undefined,
    { ...user, is_anonymous: true },
    { ...user, email_confirmed_at: null },
    {
      email_confirmed_at: user.email_confirmed_at,
      user_metadata: user.app_metadata,
    },
  ])
    assert.ok(!f(u));
});
test("preserva identidad, filtros y cursor y excluye historial de la lista", async () => {
  const a = preparar({ items: [dto], siguiente_cursor: null });
  const r = await a.bandeja(
    "cuenta",
    { ...a.inicial, consulta: "A & B" },
    "a+b",
  );
  const [url, o] = a.llamadas[0];
  const params = new URLSearchParams(url.split("?")[1]);
  assert.equal(params.get("consulta"), "A & B");
  assert.equal(params.get("cursor"), "a+b");
  assert.equal(o.identidadEsperada, "cuenta");
  assert.equal(r.items[0].historial, undefined);
});
test("rechaza otro caso, contexto ajeno y falta de permisos", async () => {
  await assert.rejects(preparar(dto).consultar("u", 2));
  await assert.rejects(
    preparar({
      ...dto,
      contexto: {
        disponible: true,
        persona: { id_usuario_PK: 8, nombre: "X" },
      },
    }).consultar("u", 3),
  );
  const a = preparar(dto, 403);
  await assert.rejects(a.consultar("u", 3), a.SinAcceso);
});
test("valida cierre y no repite escrituras ante 503", async () => {
  const a = preparar(null, 503);
  await assert.rejects(a.decidir("u", dto, "Resuelto", "nota"));
  await assert.rejects(a.decidir("u", dto, "Descartado", " "));
  assert.equal(a.llamadas.length, 0);
  await assert.rejects(a.decidir("u", dto, "Descartado", " razón "), /503/);
  assert.equal(a.llamadas.length, 1);
  assert.equal(a.llamadas[0][1].cuerpo.nota_interna, "razón");
});

test("la medida identifica publicación, reporte, visibilidad esperada y clave", async () => {
  const a = preparar({ id_publicacion: 8, id_actuacion: 2, oculta: true });
  const d = {
    ...dto,
    tipo: "Publicacion",
    id_usuario_reportado: null,
    id_publicacion_reportada: 8,
    contexto: {
      disponible: true,
      publicacion: { id_publicacion: 8, oculta: false },
    },
  };
  await assert.rejects(a.moderar("u", d, " ", "clave"));
  await a.moderar("u", d, " motivo ", "clave");
  const [ruta, op] = a.llamadas[0];
  assert.equal(ruta, "/api/admin/publicaciones/8/moderacion");
  assert.equal(op.claveIdempotencia, "clave");
  assert.deepEqual(
    { ...op.cuerpo },
    { id_reporte: 3, oculta: true, oculta_esperada: false, motivo: "motivo" },
  );
});
