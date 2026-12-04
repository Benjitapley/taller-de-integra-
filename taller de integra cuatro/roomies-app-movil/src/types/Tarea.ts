import type { EstadoTareaDto } from "@/types/api/TareasDto";

// M4S3-D03 - modelo de tarea que usa la pantalla (ya validado por el servicio).

export type EstadoTarea = EstadoTareaDto;

/** Filtro de la lista: "Todas" no envia `estado` a la API. */
export type FiltroTareas = "Todas" | EstadoTarea;

export interface TareaArriendo {
  idTarea: number;
  idArriendo: number;
  titulo: string;
  descripcion: string | null;
  /** null = sin asignar (por ejemplo, tras el retiro de quien la tenia). */
  idAsignado: number | null;
  estado: EstadoTarea;
  idCreador: number | null;
  fechaCreacion: string | null;
}
