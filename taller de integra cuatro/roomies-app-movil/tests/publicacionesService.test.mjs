import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

// Ejecuta los módulos reales. Ninguna prueba tiene acceso a Supabase, .env o red.
const cache = new Map();
const rutas = {
  "@/adapters/publicacionAdapter": "../src/adapters/publicacionAdapter.ts",
  "@/constants/camposPublicacion": "../src/constants/camposPublicacion.ts",
  "@/mocks/publicaciones": "../src/mocks/publicaciones.ts",
};
function cargar(ruta) {
  if (cache.has(ruta)) return cache.get(ruta);
  const fuente = readFileSync(new URL(ruta, import.meta.url), "utf8");
  const compilado = ts.transpileModule(fuente, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const modulo = { exports: {} };
  runInNewContext(compilado, {
    exports: modulo.exports,
    FormData,
    URL,
    URLSearchParams,
    process: { env: { EXPO_PUBLIC_API_URL: "https://render.test" } },
    require(nombre) {
      if (nombre === "@/services/httpClient") return {
        solicitarFormulario: () => { throw new Error("El transporte real no está permitido en estas pruebas"); },
      };
      assert.ok(rutas[nombre], `Dependencia inesperada: ${nombre}`);
      return cargar(rutas[nombre]);
    },
  });
  cache.set(ruta, modulo.exports);
  return modulo.exports;
}
const servicio = cargar("../src/services/publicacionesService.ts");
const adapter = cargar("../src/adapters/publicacionAdapter.ts");
const { publicacionesMock } = cargar(rutas["@/mocks/publicaciones"]);

test("el detalle de Inicio conserva sus publicaciones demostrativas", async () => {
  for (const publicacion of publicacionesMock) {
    assert.equal(await servicio.obtenerPublicacionPorId(String(publicacion.idPublicacion)), publicacion);
    assert.equal(typeof publicacion.idPublicacion, "number");
  }
});

function avisoRender(id) {
  return {
    id, titulo: "[PRUEBA QA] Aviso", descripcion: "Solo para pruebas", ubicacion: "Temuco",
    tipo: "Arrendador", estado: "Disponible", precio: 120000, cupos_totales: 1,
    cupos_disponibles: null, imagen: "/imagenes/p_prueba.png",
  };
}

test("Buscar pide páginas de Render, conserva la consulta y deja la fila adicional para la siguiente página", async () => {
  const solicitudes = [];
  const enviar = async (ruta, opciones) => {
    const filtros = new URL(ruta, "https://render.test").searchParams;
    solicitudes.push([filtros.get("consulta"), filtros.get("limite"), filtros.get("offset"), opciones.autenticada]);
    const offset = Number(filtros.get("offset"));
    const datos = Array.from({ length: 21 - offset }, (_, indice) => avisoRender(offset + indice + 1));
    return { exito: true, estadoHttp: 200, datos };
  };
  const primera = await servicio.obtenerPublicaciones("  prueba qa  ", 0, enviar);
  assert.equal(primera.publicaciones.length, 20);
  assert.equal(primera.siguienteOffset, 20);
  assert.equal(primera.publicaciones[0].idPublicacion, 1);
  assert.equal(primera.publicaciones[0].cuposDisponibles, null);
  assert.equal(primera.publicaciones[0].idUsuario, undefined);
  assert.equal(primera.publicaciones[0].imagenPrincipalUrl, "https://render.test/imagenes/p_prueba.png");
  const segunda = await servicio.obtenerPublicaciones("prueba qa", primera.siguienteOffset, enviar);
  assert.equal(segunda.publicaciones.length, 1);
  assert.equal(segunda.publicaciones[0].idPublicacion, 21);
  assert.equal(segunda.siguienteOffset, null);
  assert.deepEqual(solicitudes, [["prueba qa", "21", "0", false], ["prueba qa", "21", "20", false]]);
});

test("distingue el catálogo vacío de una respuesta inválida", async () => {
  const vacia = await servicio.obtenerPublicaciones("", 0, async () => ({
    exito: true, estadoHttp: 200, datos: [],
  }));
  assert.equal(vacia.publicaciones.length, 0);
  assert.equal(vacia.siguienteOffset, null);
  await assert.rejects(
    servicio.obtenerPublicaciones("", 0, async () => ({ exito: true, estadoHttp: 200, datos: [{}] })),
    /interpretar una publicación/,
  );
});

test("las tarjetas de Buscar consultan su detalle público y distinguen un 404", async () => {
  const detalle = await servicio.obtenerDetalleCatalogo("37", async (ruta, opciones) => {
    assert.equal(ruta, "/api/publicaciones/37/detalle");
    assert.equal(opciones.autenticada, false);
    return { exito: true, estadoHttp: 200, datos: avisoRender(37) };
  });
  assert.equal(detalle.idPublicacion, 37);
  assert.equal(await servicio.obtenerDetalleCatalogo(999, async () => ({
    exito: false, estadoHttp: 404, codigo: "http", error: "No encontrado",
  })), null);
});

test("el detalle devuelve null para IDs ausentes o inválidos", async () => {
  for (const id of ["", "invalido", 0, -1, 1.5, 999999]) {
    assert.equal(await servicio.obtenerPublicacionPorId(id), null);
  }
});

test("el adaptador orientativo conserva el ID numérico y no inventa autor, origen o estado", () => {
  const resumen = adapter.adaptarPublicacion({
    id: 7, title: "Título", description: "Descripción", location_address: "Temuco",
    monthly_price: "250000", available_spots: 2, created_at: "2026-11-05",
  });
  assert.equal(resumen.idPublicacion, 7);
  assert.equal(resumen.precio, 250000);
  assert.equal(resumen.cuposDisponibles, 2);
  for (const campo of ["idUsuario", "tipo", "estado", "cuposTotales"]) assert.equal(campo in resumen, false);
});

const valores = {
  tipo: "Arrendador", titulo: "Arriendo de prueba", descripcion: "Descripción de prueba",
  precio: "250000", ubicacion: "Temuco", tipoVivienda: "casa", cupos: "2",
  enlaceReferencia: "", aceptaMascotas: false, tiposMascotas: [], condicionesMascotas: "",
  permitirComentarios: true,
};

test("la creación conserva multipart, la ruta común y el autor derivado del JWT", async () => {
  let llamada;
  const resultado = await servicio.crearPublicacion(valores, async (ruta, opciones) => {
    llamada = { ruta, opciones };
    return { exito: true, estadoHttp: 201, datos: { id: 123 } };
  });
  assert.equal(resultado.exito, true);
  assert.equal(resultado.datos.id, 123);
  assert.equal(llamada.ruta, "/api/publicaciones");
  assert.equal(llamada.opciones.metodo, "POST");
  assert.ok(llamada.opciones.cuerpo instanceof FormData);
  assert.equal(llamada.opciones.cuerpo.get("precio"), "250000");
  assert.equal(llamada.opciones.cuerpo.get("categoria"), "ofrezco");
  assert.equal(llamada.opciones.cuerpo.has("idUsuario"), false);
  assert.equal(llamada.opciones.cuerpo.has("autor_id"), false);
});

test("la creación mantiene el error de sesión sin tratarlo como éxito", async () => {
  const error = { exito: false, codigo: "no_autorizado", error: "Sesión rechazada", estadoHttp: 401 };
  const resultado = await servicio.crearPublicacion(valores, async () => error);
  assert.equal(resultado, error);
});
