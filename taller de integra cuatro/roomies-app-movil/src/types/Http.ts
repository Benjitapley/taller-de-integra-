export type CodigoErrorHttp =
  | "configuracion"
  | "peticion_invalida"
  | "sin_sesion"
  | "sesion_no_disponible"
  | "no_autorizado"
  | "sin_permiso"
  | "http"
  | "red"
  | "tiempo_agotado"
  | "respuesta_invalida";

export interface ErrorHttp {
  exito: false;
  codigo: CodigoErrorHttp;
  error: string;
  estadoHttp?: number;
  /**
   * Slug corto del cuerpo del error del servicio (`code`/`codigo`), p. ej. RENTAL_NOT_FOUND.
   * Permite distinguir un 404 del servicio («sin arriendo») del 404 genérico del Gateway.
   */
  codigoServicio?: string;
  /** Código estable de error de los contratos de publicaciones, postulaciones y reportes. */
  codigoServidor?: string;
}

export type ResultadoHttp =
  | { exito: true; datos: unknown; estadoHttp: number }
  | ErrorHttp;

export interface OpcionesPeticionHttp {
  metodo?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  cuerpo?: unknown;
  /** Las peticiones son protegidas salvo que se indique false explícitamente. */
  autenticada?: boolean;
  /** Si se indica, solo usar el token de esta identidad. */
  identidadEsperada?: string;
  /** Clave estable para reintentar un POST sin duplicar la operación. */
  claveIdempotencia?: string;
  /** Tiempo máximo de fetch y lectura del cuerpo; por defecto, 15 segundos. */
  tiempoLimiteMs?: number;
  /**
   * Cabeceras adicionales. No pueden reemplazar Authorization, Content-Type, Accept,
   * Host ni Content-Length: si lo intentan, la petición se rechaza.
   */
  headers?: Record<string, string>;
}

/** Formulario multipart; fetch genera Content-Type con su boundary. */
export interface OpcionesFormularioHttp extends Omit<OpcionesPeticionHttp, "metodo" | "cuerpo"> {
  /** POST por defecto; GET no admite formulario. */
  metodo?: "POST" | "PUT" | "PATCH" | "DELETE";
  cuerpo: FormData;
}
