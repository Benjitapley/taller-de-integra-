import { solicitarJson } from "@/services/httpClient";
import type { ErrorHttp } from "@/types/Http";

export type PersonaArriendo = {
  id: number;
  nombre: string;
  estado?: string;
};

export type GestionArriendo = {
  idArriendo: number;
  integrantes: PersonaArriendo[];
  postulantes: PersonaArriendo[];
  puedeRetirar: boolean;
};

function esId(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor > 0;
}

function filasDe(datos: unknown, claves: string[]): unknown[] | null {
  if (Array.isArray(datos)) return datos;
  if (typeof datos !== "object" || datos === null) return null;
  const objeto = datos as Record<string, unknown>;
  for (const clave of claves) {
    if (Array.isArray(objeto[clave])) return objeto[clave] as unknown[];
  }
  return null;
}

function personaDe(valor: unknown): PersonaArriendo | null {
  if (typeof valor !== "object" || valor === null) return null;
  const p = valor as Record<string, unknown>;
  const id = p.id_integrante ?? p.id_usuario ?? p.id_persona ?? p.id;
  if (!esId(id)) return null;
  const nombre = [p.nombre, p.nombre_completo, p.display_name, p.email]
    .find((dato): dato is string => typeof dato === "string" && dato.trim().length > 0);
  const estado = p.estado;
  return { id, nombre: nombre?.trim() ?? `Integrante ${id}`, ...(typeof estado === "string" ? { estado } : {}) };
}

/** El endpoint privado devuelve el arriendo asociado solo a la cuenta dueña. */
export async function obtenerIdArriendoDePublicacion(idPublicacion: number): Promise<
  { exito: true; idArriendo: number | null } | ErrorHttp
> {
  if (!esId(idPublicacion)) {
    return { exito: false, codigo: "peticion_invalida", error: "El ID de la publicación no es válido." };
  }
  const resultado = await solicitarJson(`/api/publicaciones/${idPublicacion}`);
  if (!resultado.exito) return resultado;
  if (typeof resultado.datos !== "object" || resultado.datos === null) {
    return { exito: false, codigo: "respuesta_invalida", error: "El detalle privado no tiene el formato esperado." };
  }
  const idArriendo = (resultado.datos as Record<string, unknown>).id_arriendo;
  if (idArriendo === null) return { exito: true, idArriendo: null };
  if (!esId(idArriendo)) {
    return { exito: false, codigo: "respuesta_invalida", error: "El detalle privado no devolvió un ID de arriendo válido." };
  }
  return { exito: true, idArriendo };
}

export type ResultadoGestionArriendo =
  | { exito: true; datos: GestionArriendo }
  | ErrorHttp;

/** Carga la relación del arriendo, sus integrantes activos y las postulaciones aún no aceptadas. */
export async function obtenerGestionArriendo(idArriendo: number, idPublicacion: number): Promise<ResultadoGestionArriendo> {
  if (!esId(idArriendo) || !esId(idPublicacion)) {
    return { exito: false, codigo: "peticion_invalida", error: "El ID del arriendo o de la publicación no es válido." };
  }

  const [respuestaIntegrantes, respuestaPostulantes] = await Promise.all([
    solicitarJson(`/api/arriendos/${idArriendo}/integrantes?limite=100`),
    solicitarJson(`/api/publicaciones/${idPublicacion}/postulantes`),
  ]);
  if (!respuestaIntegrantes.exito) return respuestaIntegrantes;
  if (!respuestaPostulantes.exito) return respuestaPostulantes;

  const filasIntegrantes = filasDe(respuestaIntegrantes.datos, ["items"]);
  const filasPostulantes = filasDe(respuestaPostulantes.datos, ["postulantes", "items", "resultados"]);
  if (!filasIntegrantes || !filasPostulantes) {
    return { exito: false, codigo: "respuesta_invalida", error: "El servicio devolvió integrantes o postulantes en un formato inesperado." };
  }

  const integrantes = filasIntegrantes.map(personaDe);
  const postulantes = filasPostulantes.map(personaDe);
  if (integrantes.some((persona) => persona === null) || postulantes.some((persona) => persona === null)) {
    return { exito: false, codigo: "respuesta_invalida", error: "El servicio devolvió personas sin un identificador válido." };
  }
  const miembrosActivos = integrantes as PersonaArriendo[];
  const idsActivos = new Set(miembrosActivos.map((integrante) => integrante.id));
  const solicitudes = (postulantes as PersonaArriendo[]).filter((persona) => {
    const estado = persona.estado?.toLowerCase();
    const aceptada = estado === "aceptada" || estado === "accepted" || estado === "activa" || estado === "active";
    return !aceptada && !idsActivos.has(persona.id);
  });
  const puedeRetirar = typeof (respuestaIntegrantes.datos as Record<string, unknown>).puede_retirar === "boolean"
    ? (respuestaIntegrantes.datos as Record<string, unknown>).puede_retirar as boolean
    : false;
  return { exito: true, datos: { idArriendo, integrantes: miembrosActivos, postulantes: solicitudes, puedeRetirar } };
}

export type ResultadoRetiroIntegrante = { exito: true } | ErrorHttp;

/** POST canónico: la interfaz no elimina localmente si el servidor no confirma el retiro. */
export async function retirarIntegranteArriendo(
  idArriendo: number,
  idIntegrante: number,
  motivo: string,
): Promise<ResultadoRetiroIntegrante> {
  if (!esId(idArriendo) || !esId(idIntegrante) || motivo.trim().length < 1 || motivo.trim().length > 500) {
    return { exito: false, codigo: "peticion_invalida", error: "Indica un motivo de retiro de 1 a 500 caracteres." };
  }
  const resultado = await solicitarJson(`/api/arriendos/${idArriendo}/expulsiones`, {
    metodo: "POST",
    cuerpo: { id_usuario: idIntegrante, motivo: motivo.trim(), confirmo: true },
  });
  return resultado.exito ? { exito: true } : resultado;
}
