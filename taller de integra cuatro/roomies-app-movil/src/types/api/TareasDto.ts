// M4S3-D03 - DTO de tareas del arriendo (Contrato de microservicios Sprint 3 v2, cap. 6.3,
// ajustado por la decision D04 del backlog TI2: sin borrado, sin fecha limite, sin reapertura).

export type EstadoTareaDto = "Pendiente" | "Completada";

export const LIMITE_TAREAS_POR_PAGINA = 20;
export const LIMITE_PAGINA_TAREAS_MINIMO = 1;
export const LIMITE_PAGINA_TAREAS_MAXIMO = 100;
export const LARGO_TITULO_TAREA_MAXIMO = 120;
export const LARGO_DESCRIPCION_TAREA_MAXIMO = 1000;

/** Respuesta de tarea (GET de la lista y POST/PATCH). */
export interface TareaDto {
  id_tarea: number;
  id_arriendo: number;
  titulo: string; // 1-120
  descripcion?: string | null; // <= 1000
  id_asignado?: number | null; // integrante activo; null si quedo sin asignar tras un retiro
  estado: EstadoTareaDto;
  id_creador?: number;
  fecha_creacion?: string; // ISO 8601 UTC
}

/** Cuerpo de POST /api/arriendos/{id}/tareas. */
export interface TareaCrearDto {
  titulo: string;
  descripcion?: string;
  id_asignado?: number;
}

/** Cuerpo de PATCH /api/tareas/{id}: el contrato solo acepta id_asignado. */
export interface TareaAsignarDto {
  id_asignado: number;
}

/** Cuerpo de PATCH /api/tareas/{id}/estado: solo existe "Completada" (no se reabre). */
export interface TareaEstadoDto {
  estado: "Completada";
}
