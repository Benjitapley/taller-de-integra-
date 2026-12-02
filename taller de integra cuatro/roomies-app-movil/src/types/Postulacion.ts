export type EstadoPostulacion =
  | 'Pendiente'
  | 'Preseleccionada'
  | 'Aceptada'
  | 'Rechazada'
  | 'Cancelada';

// Motivos fijos de cancelación del contrato (sección 2). Cualquier otro texto en
// una postulación Cancelada se muestra tal cual, sin interpretarlo.
export const MOTIVO_RETIRO_VOLUNTARIO = 'Retiro voluntario';
export const MOTIVO_CIERRE_PUBLICACION = 'Cierre de publicación';
export const MOTIVO_OTRO_ARRIENDO = 'Incorporación a otro arriendo';

export interface Postulacion {
  idPostulacion: number;
  idPublicacion: number;
  idUsuario: number;
  estado: EstadoPostulacion;
  fechaPostulacion: string;
  fechaEstado?: string;
  tituloPublicacion?: string;
  estadoPublicacion?: string;
  /** Texto del arrendador al rechazar, o motivo fijo de cancelación. */
  motivo?: string;
  /** Solo viene con la postulación Aceptada (contrato 4.2). */
  idArriendo?: number;
}

export interface PaginaPostulaciones {
  items: Postulacion[];
  /** null cuando no hay más páginas. */
  siguienteCursor: string | null;
}

// ---------------------------------------------------------------------------
// Postulantes de un aviso, vistos por su dueño (M4S3-C04)
// ---------------------------------------------------------------------------

/** Operación de aceptación registrada por Listado mientras Convivencia incorpora. */
export interface OperacionAceptacion {
  idOperacion?: string;
  /** "Pendiente" mientras no se confirma; otros valores se muestran sin interpretarlos. */
  estado: string;
  /** Código del servidor si la incorporación fue rechazada. */
  codigoError?: string;
}

/**
 * Una postulación vista por el arrendador. El resumen público del postulante
 * (nombre, edad, foto) es opcional: se muestra solo si el servidor lo envía.
 */
export interface Postulante extends Postulacion {
  nombre?: string;
  edad?: number;
  fotoUrl?: string;
  /** true mientras Convivencia no confirma el ingreso; la postulación sigue sin estar Aceptada. */
  incorporacionPendiente: boolean;
  operacion?: OperacionAceptacion;
}

export interface PaginaPostulantes {
  items: Postulante[];
  /** null cuando no hay más páginas. */
  siguienteCursor: string | null;
}
