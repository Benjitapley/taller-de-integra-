import type { ResultadoMiArriendo } from "@/types/Arriendo";

// M4S3-D04 - estado compartido de «¿sigo perteneciendo a mi arriendo?» para Mi arriendo, el chat y las tareas.
//
// Problema que resuelve: cada pantalla guarda sus propios datos privados (integrantes, mensajes, tareas) y
// antes solo se enteraba de un retiro cuando ELLA recibia un 403. Con la pila de navegacion eso deja datos
// vivos en las pantallas de abajo (volver atras los recupera). Aqui, cuando cualquiera detecta la perdida,
// todas las demas la reciben y borran lo suyo; y mientras se sepa que no hay acceso, ninguna pide datos.
//
// La fuente de verdad sigue siendo la API (el servidor decide): este almacen solo evita mostrar o pedir datos
// que ya sabemos que no corresponden.

export type EstadoAcceso = "desconocido" | "con_acceso" | "sin_acceso";

export interface OpcionesAccesoConvivencia {
  /** Consulta Mi arriendo (GET /api/arriendos/mio) para volver a confirmar la pertenencia. */
  verificar?: () => Promise<ResultadoMiArriendo>;
}

export function crearAccesoConvivencia(opciones: OpcionesAccesoConvivencia = {}) {
  let estado: EstadoAcceso = "desconocido";
  // Cambia con cada cambio de estado o comprobacion: una respuesta de una comprobacion vieja se descarta.
  let generacion = 0;
  const oyentes = new Set<() => void>();

  function suscribir(oyente: () => void) {
    oyentes.add(oyente);
    return () => {
      oyentes.delete(oyente);
    };
  }

  function obtenerEstado(): EstadoAcceso {
    return estado;
  }

  function fijar(siguiente: EstadoAcceso) {
    if (siguiente === estado) return;
    estado = siguiente;
    oyentes.forEach((oyente) => oyente());
  }

  /** Mi arriendo confirmo la pertenencia. */
  function confirmar() {
    generacion += 1;
    fijar("con_acceso");
  }

  /** Alguien (Mi arriendo, el chat, las tareas o una comprobacion) detecto que ya no hay acceso. */
  function revocar() {
    generacion += 1;
    fijar("sin_acceso");
  }

  /** Cierre de sesion o cambio de cuenta: no se sabe nada de la cuenta nueva. */
  function limpiar() {
    generacion += 1;
    fijar("desconocido");
  }

  /**
   * Vuelve a preguntar a la API (al volver del segundo plano o con «Comprobar de nuevo»).
   * Un fallo transitorio (red, 5xx) no cambia nada: no se pierde ni se concede acceso por no poder preguntar.
   */
  async function comprobar(): Promise<EstadoAcceso> {
    if (!opciones.verificar) return estado;
    const numero = ++generacion;
    let resultado: ResultadoMiArriendo;
    try {
      resultado = await opciones.verificar();
    } catch {
      return estado;
    }
    if (numero !== generacion) return estado;
    if (resultado.exito) confirmar();
    else if (resultado.codigo === "sin_pertenencia" || resultado.codigo === "sin_permiso") revocar();
    return estado;
  }

  return { suscribir, obtenerEstado, confirmar, revocar, limpiar, comprobar };
}

export type AccesoConvivencia = ReturnType<typeof crearAccesoConvivencia>;
