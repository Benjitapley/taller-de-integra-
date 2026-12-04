import type { ErrorHttp } from "@/types/Http";

// Mensajes por `codigo` del contrato (1.4). El cliente decide el texto; el del
// servidor no se muestra. Si el código no se conoce, se usa el mensaje genérico.
const MENSAJES_POR_CODIGO: Record<string, string> = {
  correo_no_verificado: "Verifica tu correo para poder publicar.",
  sin_permiso: "No tienes permiso para realizar esta acción.",
  archivo_muy_grande: "Una de las fotos pesa más de 5 MB. Elige una más liviana.",
  tipo_archivo_no_permitido: "Solo se aceptan fotos JPG, PNG o WEBP.",
  validacion: "Revisa los datos de la publicación: alguno no es válido.",
  publicacion_cerrada: "Esta publicación está cerrada.",
  configuracion_bloqueada: "Esta configuración ya no se puede modificar.",
  sin_cupos: "La publicación no tiene cupos disponibles.",
  estado_invalido:
    "No se puede hacer el cambio en el estado actual: la capacidad no puede ser menor que los integrantes, o hay una aceptación en curso. Recarga el aviso e inténtalo más tarde.",
  demasiados_intentos: "Demasiados intentos. Espera un momento e inténtalo otra vez.",
  dependencia_no_disponible:
    "Un servicio no respondió. Puedes reintentar: no se creará una publicación duplicada.",
};

export function mensajeDeError(error: ErrorHttp): string {
  return (error.codigoServidor && MENSAJES_POR_CODIGO[error.codigoServidor]) || error.error;
}

// Mensajes de postulación. Reemplazan a los de arriba porque el mismo código
// (p. ej. correo_no_verificado) se explica distinto al postular que al publicar.
// Cubren los 409 del contrato 4.2 y el 403 de publicación propia.
const MENSAJES_POSTULACION: Record<string, string> = {
  postulacion_duplicada: "Ya tienes una postulación abierta a esta publicación.",
  reingreso_no_permitido: "No puedes volver a postular: saliste de este arriendo o te retiraron de él.",
  estado_invalido: "Ya no puedes postular a esta publicación porque tu postulación anterior fue rechazada.",
  sin_cupos: "Esta publicación ya no tiene cupos disponibles.",
  publicacion_cerrada: "Esta publicación está cerrada y no admite postulaciones.",
  ya_pertenece_a_arriendo: "Ya perteneces a un arriendo, así que no puedes postular a otro.",
  sin_permiso: "No puedes postular a una publicación tuya.",
  correo_no_verificado: "Verifica tu correo para poder postular.",
  no_encontrado: "No encontramos esta postulación o publicación.",
  demasiados_intentos: "Demasiados intentos. Espera un momento e inténtalo otra vez.",
};

// Mensajes del retiro (POST /api/postulaciones/{id}/retiro).
const MENSAJES_RETIRO: Record<string, string> = {
  estado_invalido:
    "Esta postulación ya no se puede retirar: solo se retiran las que están Pendientes o Preseleccionadas.",
  sin_permiso: "Solo quien postuló puede retirar la postulación.",
  no_encontrado: "No encontramos esta postulación.",
  demasiados_intentos: "Demasiados intentos. Espera un momento e inténtalo otra vez.",
};

function elegir(error: ErrorHttp, tabla: Record<string, string>): string {
  return (error.codigoServidor && tabla[error.codigoServidor]) || error.error;
}

// Listado todavía responde {"detail": ...} sin `codigo` al postular: sin código, el estado
// HTTP es lo único que distingue el caso, y un 409 reúne varias causas.
export const mensajeDePostulacion = (error: ErrorHttp): string => {
  if (!error.codigoServidor) {
    if (error.estadoHttp === 409) {
      return "No se pudo postular: ya tienes una postulación vigente, la publicación está cerrada o ya no tiene cupos.";
    }
    if (error.estadoHttp === 403) return "No puedes postular a esta publicación.";
  }
  return elegir(error, MENSAJES_POSTULACION);
};
// Mensajes de la decisión del arrendador (PATCH /api/postulaciones/{id}/estado).
const MENSAJES_DECISION: Record<string, string> = {
  estado_invalido: "La postulación cambió de estado. Actualiza la lista y revisa qué puedes hacer.",
  sin_cupos: "Ya no quedan cupos disponibles en esta publicación.",
  publicacion_cerrada: "Esta publicación está cerrada: ya no se pueden aceptar postulaciones.",
  ya_pertenece_a_arriendo: "Esta persona ya pertenece a un arriendo, así que no puede ser aceptada.",
  reingreso_no_permitido: "Esta persona no puede volver a este arriendo.",
  sin_permiso: "Solo el dueño de la publicación puede decidir sobre sus postulaciones.",
  no_encontrado: "No encontramos esta postulación.",
  validacion: "Revisa el motivo: es obligatorio al rechazar y admite hasta 500 caracteres.",
  demasiados_intentos: "Demasiados intentos. Espera un momento e inténtalo otra vez.",
  // Códigos con que Listado registra una incorporación rechazada (operacion.codigo_error), en minúscula.
  no_capacity: "Ya no quedan cupos disponibles: la persona no pudo ingresar al arriendo.",
  application_already_processed: "Esta postulación ya tiene otra aceptación. Actualiza la lista.",
  user_not_enabled: "La persona no está habilitada para incorporarse a un arriendo.",
  user_already_active: "Esta persona ya pertenece a un arriendo, así que no puede ser aceptada.",
  forbidden: "No se pudo completar el ingreso. Inténtalo más tarde.",
  invalid_request: "No se pudo completar el ingreso. Inténtalo más tarde.",
  // Códigos que Listado envía en `code` (mayúsculas) al decidir; llegan como `codigoServicio`.
  idempotency_conflict: "Esta decisión ya se estaba procesando con otros datos. Actualiza la lista e inténtalo de nuevo.",
  publication_closed: "Esta publicación está cerrada: ya no se pueden aceptar postulaciones.",
  capacity_version_conflict: "La capacidad del aviso cambió. Actualiza la lista e inténtalo de nuevo.",
};

// Listado todavía responde {"detail": ...} sin `codigo` en estas decisiones: sin código,
// el estado HTTP es lo único que distingue el caso.
export const mensajeDeDecision = (
  error: ErrorHttp,
  decision?: "Preseleccionada" | "Aceptada" | "Rechazada",
): string => {
  // Listado envía `code` en mayúsculas (llega como `codigoServicio`); `codigo` en minúscula
  // llega como `codigoServidor`. Se busca por cualquiera de los dos, en minúscula.
  const codigo = error.codigoServidor ?? error.codigoServicio?.toLowerCase();
  if (decision !== "Rechazada" && (codigo === "validacion" || error.estadoHttp === 422)) {
    return "No se pudo aplicar la decisión. Verifica el estado del postulante y vuelve a intentarlo.";
  }
  const porCodigo = codigo ? MENSAJES_DECISION[codigo] : undefined;
  if (porCodigo) return porCodigo;
  // Sin código, o con uno que no está en la tabla, el estado HTTP es lo único que distingue el caso.
  if (error.estadoHttp === 409) {
    return "No se pudo aplicar la decisión: la postulación cambió, no quedan cupos, la publicación está cerrada o hay una aceptación en curso. Actualiza la lista.";
  }
  if (error.estadoHttp === 403) return "Solo el dueño de la publicación puede decidir sobre sus postulaciones.";
  if (error.estadoHttp === 404) return "No encontramos esta postulación.";
  if (error.estadoHttp === 422) return "Revisa el motivo: es obligatorio al rechazar y admite hasta 500 caracteres.";
  return error.error;
};

// Listado responde el retiro sin `codigo`: 403 si no es el postulante, 404 si no existe.
// El 409 reúne dos causas (incorporación en curso o estado no retirable); el mensaje las menciona.
export const mensajeDeRetiro = (error: ErrorHttp): string => {
  if (!error.codigoServidor) {
    if (error.estadoHttp === 403) return MENSAJES_RETIRO.sin_permiso;
    if (error.estadoHttp === 404) return MENSAJES_RETIRO.no_encontrado;
    if (error.estadoHttp === 409) {
      return "No se pudo retirar: la postulación ya no está abierta o su incorporación sigue en curso. Revisa su estado e inténtalo más tarde.";
    }
  }
  return elegir(error, MENSAJES_RETIRO);
};