#!/usr/bin/env node
// M4S3-D05 - corre el verificador de contrato contra una API REAL (Gateway de TI2).
//
//   API_URL=https://gateway.ejemplo TOKEN_ANA=... TOKEN_BETO=... TOKEN_DUENO=... [TOKEN_ADMIN=...] [TOKEN_RETIRADO=...] \
//     node scripts/verificar-contrato.mjs [--mutaciones]
//
// Los tokens son access_token de Supabase de cuentas DE PRUEBA (ANA y BETO integrantes del mismo arriendo; DUENO el
// arrendador dueño del aviso, no residente). No se guardan ni se imprimen. Sin --mutaciones solo hace lecturas.
// Con --mutaciones crea una tarea y un mensaje de prueba en ese arriendo. Termina con codigo 1 si hay diferencias.
import { crearCargador } from "../tests/helpers/cargarModulos.mjs";
import { tablaMarkdown, verificarContrato } from "./verificar-contrato-lib.mjs";

const base = (process.env.API_URL ?? "").replace(/\/+$/, "");
if (!base) {
  console.error("Falta API_URL (la URL del Gateway, sin /api al final).");
  process.exit(2);
}
const tokens = { ANA: process.env.TOKEN_ANA, BETO: process.env.TOKEN_BETO, DUENO: process.env.TOKEN_DUENO, ADMIN: process.env.TOKEN_ADMIN, RETIRADO: process.env.TOKEN_RETIRADO };
for (const obligatorio of ["ANA", "BETO", "DUENO"]) {
  if (!tokens[obligatorio]) {
    console.error(`Falta TOKEN_${obligatorio}.`);
    process.exit(2);
  }
}

/** Misma forma que solicitarJson (ver src/services/httpClient.ts), con un token por persona. */
const enviarCon = (token) => async (ruta, opciones = {}) => {
  let respuesta;
  try {
    respuesta = await fetch(`${base}${ruta}`, {
      method: opciones.metodo ?? "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(opciones.cuerpo ? { "Content-Type": "application/json" } : {}) },
      body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined,
    });
  } catch {
    return { exito: false, codigo: "red", error: "Sin conexión" };
  }
  let datos = null;
  try { datos = await respuesta.json(); } catch { datos = null; }
  if (respuesta.ok) return { exito: true, datos, estadoHttp: respuesta.status };
  const codigoServicio = typeof datos?.codigo === "string" ? datos.codigo : typeof datos?.code === "string" ? datos.code : undefined;
  return { exito: false, codigo: respuesta.status === 403 ? "sin_permiso" : respuesta.status === 401 ? "no_autorizado" : "http", error: `HTTP ${respuesta.status}`, estadoHttp: respuesta.status, codigoServicio };
};

const cargar = crearCargador({
  externos: { "@/services/httpClient": { solicitarJson: () => { throw new Error("no se usa"); } } },
  entorno: { EXPO_PUBLIC_API_URL: base },
});
const { consultarMiArriendo } = cargar("src/services/arriendosService.ts");
const { listarMensajes } = cargar("src/services/conversacionesService.ts");
const { listarTareas } = cargar("src/services/tareasService.ts");

const enviarDe = Object.fromEntries(Object.entries(tokens).filter(([, t]) => t).map(([n, t]) => [n, enviarCon(t)]));
const resultado = await verificarContrato({
  enviarDe,
  app: { consultarMiArriendo, listarMensajes, listarTareas },
  mutaciones: process.argv.includes("--mutaciones"),
});
console.log(tablaMarkdown(resultado));
console.log(`\n${resultado.filas.length - resultado.diferencias.length}/${resultado.filas.length} casos coinciden con el contrato.`);
process.exit(resultado.diferencias.length === 0 ? 0 : 1);
