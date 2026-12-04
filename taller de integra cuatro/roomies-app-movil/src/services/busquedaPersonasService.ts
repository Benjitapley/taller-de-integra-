import { solicitarJson } from "@/services/httpClient";
import type { ErrorHttp } from "@/types/Http";

export interface PersonaBuscada {
  idUsuario: number;
  nombre: string;
  edad: number | null;
  presupuesto: number | null;
  ciudad: string | null;
  zonaInteres: string | null;
  ocupacion: string | null;
}

export interface FiltrosBusquedaPersonas {
  consulta: string;
  edadMin: string;
  edadMax: string;
  presupuestoMax: string;
  zona: string;
  ocupacion: string;
  idRegion: string;
  idComuna: string;
  nombreRegion: string;
  nombreComuna: string;
}

export const FILTROS_PERSONAS_VACIOS: FiltrosBusquedaPersonas = {
  consulta: "",
  edadMin: "",
  edadMax: "",
  presupuestoMax: "",
  zona: "",
  ocupacion: "",
  idRegion: "",
  idComuna: "",
  nombreRegion: "",
  nombreComuna: "",
};

export type ResultadoBusquedaPersonas =
  | { exito: true; personas: PersonaBuscada[] }
  | { exito: false; error: string };

type ResultadoHttpPersonas = { exito: true; datos: unknown } | ErrorHttp;
type Solicitar = typeof solicitarJson;

const enteroOpcional = (valor: string, minimo: number, maximo: number): number | undefined => {
  if (!valor.trim()) return undefined;
  if (!/^\d+$/.test(valor.trim())) return NaN;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero >= minimo && numero <= maximo ? numero : NaN;
};

function adaptarPersona(valor: unknown): PersonaBuscada | null {
  if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return null;
  const p = valor as Record<string, unknown>;
  if (!Number.isSafeInteger(p.id_usuario_PK) || Number(p.id_usuario_PK) < 1 || typeof p.nombre !== "string" || !p.nombre.trim()) return null;
  const enteroNullable = (dato: unknown) => dato === null || dato === undefined
    ? null
    : typeof dato === "number" && Number.isSafeInteger(dato) && dato >= 0 ? dato : undefined;
  const edad = enteroNullable(p.edad);
  const presupuesto = enteroNullable(p.presupuesto);
  if (edad === undefined || presupuesto === undefined) return null;
  return {
    idUsuario: Number(p.id_usuario_PK),
    nombre: p.nombre.trim(),
    edad,
    presupuesto,
    ciudad: typeof p.ciudad === "string" && p.ciudad.trim() ? p.ciudad.trim() : null,
    zonaInteres: typeof p.zona_interes === "string" && p.zona_interes.trim() ? p.zona_interes.trim() : null,
    ocupacion: typeof p.ocupacion === "string" && p.ocupacion.trim() ? p.ocupacion.trim() : null,
  };
}

/** Busca perfiles públicos no propios mediante la ruta autenticada del Gateway. */
export async function buscarPersonas(
  filtros: FiltrosBusquedaPersonas,
  solicitar: Solicitar = solicitarJson,
): Promise<ResultadoBusquedaPersonas> {
  const query = new URLSearchParams();
  const consulta = filtros.consulta.trim();
  const comuna = filtros.nombreComuna.trim();
  const zona = filtros.zona.trim();
  if (consulta) query.set("consulta", consulta);
  if (comuna) query.set("comuna", comuna);
  if (zona) query.set("zona", zona);
  if (filtros.ocupacion) query.set("ocupacion", filtros.ocupacion);

  const edadMin = enteroOpcional(filtros.edadMin, 18, 120);
  const edadMax = enteroOpcional(filtros.edadMax, 18, 120);
  const presupuestoMax = enteroOpcional(filtros.presupuestoMax, 0, 2_147_483_647);
  if ([edadMin, edadMax, presupuestoMax].some(Number.isNaN) ||
      (edadMin !== undefined && edadMax !== undefined && edadMin > edadMax)) {
    return { exito: false, error: "Revisa los rangos de edad y presupuesto." };
  }
  if (edadMin !== undefined) query.set("edad_min", String(edadMin));
  if (edadMax !== undefined) query.set("edad_max", String(edadMax));
  if (presupuestoMax !== undefined) query.set("presupuesto_max", String(presupuestoMax));

  // El Gateway reenvía esta ruta al servicio de conexiones. Para la comuna,
  // enviamos el nombre del catálogo, como hace el BFF web antes de consultar.
  const queryString = query.toString();
  const ruta = `/conexiones/usuarios/otros${queryString ? `?${queryString}` : ""}`;
  const resultado: ResultadoHttpPersonas = await solicitar(ruta, { tiempoLimiteMs: 15_000 });
  if (!resultado.exito) return { exito: false, error: resultado.error };
  if (!Array.isArray(resultado.datos)) return { exito: false, error: "El servicio devolvió una lista de personas inválida." };
  const personas = resultado.datos.map(adaptarPersona);
  if (personas.some((persona) => persona === null)) {
    return { exito: false, error: "El servicio devolvió perfiles con un formato inesperado." };
  }
  return { exito: true, personas: personas as PersonaBuscada[] };
}
