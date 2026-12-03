import { z } from "zod";
import { solicitarJson } from "./httpClient";
import { ESTADOS_REPORTE, type EstadoReporte } from "./reportesService";

const cantidad = z.number().int().nonnegative().safe();
const id = cantidad.positive();
const texto = z.string();
const nombre = texto.nullish();
const estado = z.enum(ESTADOS_REPORTE);
const fecha = texto.refine((f) => Number.isFinite(Date.parse(f)));
const base = z.object({
  id_reporte: id,
  tipo: z.enum(["Usuario", "Publicacion"]),
  id_usuario_reportado: id.nullable(),
  id_publicacion_reportada: id.nullable(),
  categoria: texto,
  descripcion: texto,
  estado,
  fecha,
  id_denunciante: id,
  nombre_denunciante: nombre,
  nombre_objetivo: nombre,
});
export type Caso = z.infer<typeof base>;
function objetivo(r: Caso) {
  return r.tipo === "Usuario"
    ? !!r.id_usuario_reportado && !r.id_publicacion_reportada
    : !!r.id_publicacion_reportada && !r.id_usuario_reportado;
}
const caso = base.refine(objetivo);
const accion = z.object({
  id_actuacion: id,
  id_administrador: id,
  nombre_administrador: nombre,
  fecha,
});
const aviso = z.object({
  titulo: texto,
  precio: z.number().nullable(),
  ubicacion: texto,
  estado: texto,
});
const publicacion = aviso.extend({
  id_publicacion: id,
  descripcion: texto,
  id_propietario: id,
  nombre_propietario: nombre,
  oculta: z.boolean(),
  historial: accion
    .extend({
      id_reporte: id.nullable(),
      oculta_nueva: z.boolean(),
      motivo: texto,
    })
    .array(),
});
const persona = z.object({
  id_usuario_PK: id,
  nombre: texto,
  ciudad: nombre,
  ocupacion: nombre,
  sobre_mi: nombre,
});
const detalle = base
  .extend({
    historial: accion
      .extend({
        estado_anterior: estado,
        estado_nuevo: estado,
        nota_interna: nombre,
      })
      .array(),
    contexto: z
      .object({
        disponible: z.boolean(),
        publicacion: publicacion.nullish(),
        persona: persona.nullish(),
      })
      .nullish(),
  })
  .refine(
    (r) =>
      objetivo(r) &&
      (!r.contexto?.disponible ||
        (r.tipo === "Usuario"
          ? !r.contexto.publicacion &&
            r.contexto.persona?.id_usuario_PK === r.id_usuario_reportado
          : !r.contexto.persona &&
            r.contexto.publicacion?.id_publicacion ===
              r.id_publicacion_reportada)),
  );
export type Detalle = z.infer<typeof detalle>;

export const cambios: Record<EstadoReporte, EstadoReporte[]> = {
  Pendiente: ["En_Revision", "Descartado"],
  En_Revision: ["Resuelto", "Descartado"],
  Resuelto: [],
  Descartado: [],
};
export class SinAcceso extends Error {}
async function pedir<T>(
  usuario: string,
  ruta: string,
  esquema: z.ZodType<T>,
  cuerpo?: Record<string, unknown>,
  claveIdempotencia?: string,
) {
  if (!usuario) throw new SinAcceso();
  const r = await solicitarJson("/api/admin/" + ruta, {
    identidadEsperada: usuario,
    metodo: cuerpo ? "PATCH" : "GET",
    cuerpo,
    claveIdempotencia,
  });
  if (!r.exito) {
    if (
      r.estadoHttp === 401 ||
      r.estadoHttp === 403 ||
      r.codigo.includes("sesion")
    )
      throw new SinAcceso();
    throw new Error(
      r.estadoHttp === 503
        ? "Servicio temporalmente no disponible (503)."
        : r.error,
    );
  }
  const validado = esquema.safeParse(r.datos);
  if (!validado.success)
    throw new Error("El servicio devolvió datos incompletos o incompatibles.");
  return validado.data;
}

export const resumen = (u: string) =>
  pedir(
    u,
    "reportes/resumen",
    z.object({
      estados: z.object({
        Pendiente: cantidad,
        En_Revision: cantidad,
        Resuelto: cantidad,
        Descartado: cantidad,
      }),
      pendientes_antiguos: caso.array(),
    }),
  );
export const actividad = (u: string) =>
  pedir(
    u,
    "resumen",
    z.object({
      usuarios: cantidad,
      publicaciones: cantidad,
      conexiones: cantidad,
    }),
  );
export const publicaciones = (u: string, pagina: number) =>
  pedir(
    u,
    "publicaciones?limite=20&pagina=" + pagina,
    z.object({
      pagina: z.literal(pagina),
      hay_mas: z.boolean(),
      items: aviso
        .extend({
          id,
          cupos_totales: cantidad.nullable(),
          oculta_por_moderacion: z.boolean().optional(),
        })
        .array(),
    }),
  );
export const inicial = {
  estado: "",
  tipo: "",
  categoria: "",
  consulta: "",
  orden: "antiguos",
};
export function bandeja(u: string, f: typeof inicial, cursor: string) {
  const params = new URLSearchParams({ limite: "20" });
  for (const [campo, valor] of Object.entries({ ...f, cursor }))
    if (valor.trim()) params.set(campo, valor.trim());
  return pedir(
    u,
    "reportes?" + params,
    z.object({
      items: caso.array(),
      siguiente_cursor: texto.min(1).max(512).nullable(),
    }),
  );
}
export const consultar = (u: string, n: number) =>
  pedir(
    u,
    "reportes/" + id.parse(n),
    detalle.refine((d) => d.id_reporte === n),
  );

function validarNota(s: string, obligatoria: boolean) {
  const n = s.trim();
  if ((obligatoria && !n) || n.includes("\0") || Array.from(n).length > 1000)
    throw new Error("Revisa el motivo. El máximo es de 1000 caracteres.");
  return n;
}
export async function decidir(
  u: string,
  d: Detalle,
  nuevo: EstadoReporte,
  nota: string,
) {
  if (!cambios[d.estado].includes(nuevo))
    throw new Error("Cambio de estado no permitido.");
  return pedir(
    u,
    "reportes/" + d.id_reporte,
    detalle.refine((r) => r.id_reporte === d.id_reporte && r.estado === nuevo),
    {
      estado: nuevo,
      nota_interna: validarNota(nota, nuevo !== "En_Revision") || null,
    },
  );
}
export async function moderar(
  u: string,
  d: Detalle,
  motivo: string,
  clave: string,
) {
  const p = d.contexto?.publicacion;
  if (
    !d.contexto?.disponible ||
    !p ||
    p.id_publicacion !== d.id_publicacion_reportada ||
    !clave
  )
    throw new Error("Consulta primero la publicación.");
  return pedir(
    u,
    "publicaciones/" + p.id_publicacion + "/moderacion",
    z.object({
      id_actuacion: id,
      id_publicacion: z.literal(p.id_publicacion),
      oculta: z.literal(!p.oculta),
    }),
    {
      id_reporte: d.id_reporte,
      oculta: !p.oculta,
      oculta_esperada: p.oculta,
      motivo: validarNota(motivo, true),
    },
    clave,
  );
}
