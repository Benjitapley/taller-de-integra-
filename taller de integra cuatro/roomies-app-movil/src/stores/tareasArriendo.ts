import type { ResultadoServicio } from "@/services/conversacionesService";
import type { OpcionesListarTareas, PaginaTareas } from "@/services/tareasService";
import { LIMITE_TAREAS_POR_PAGINA } from "@/types/api/TareasDto";
import type { ErrorHttp } from "@/types/Http";
import type { FiltroTareas, TareaArriendo } from "@/types/Tarea";

// M4S3-D03 - controlador de las tareas del arriendo.
//
// Mismo patron que el chat (stores/chatArriendo.ts): el estado vive en un almacen pequeno que
// React lee con useSyncExternalStore, los servicios se inyectan (se prueba con Node, sin red) y
// toda respuesta que llega tarde (otra cuenta, pantalla cerrada, filtro cambiado) se descarta.
//
// Reglas del contrato que condicionan el diseno:
// - Solo integrantes activos leen o escriben tareas. Tras un retiro, la API responde 403 incluso
//   a una consulta directa por id: en ese caso se borran de memoria las tareas.
// - Solo el asignado activo completa. Un 403 al completar es ambiguo (no eres el asignado o ya no
//   eres integrante) y el cliente HTTP no lee el codigo del cuerpo, asi que se desambigua
//   releyendo la lista: si la lista tambien da 403, se perdio el acceso.
// - Sin borrado ni reapertura: una tarea Completada no vuelve a Pendiente.

export type FaseTareas = "cargando" | "listo" | "error" | "sin_acceso";
export type OperacionTarea = "completando" | "asignando";

export interface EstadoTareas {
  fase: FaseTareas;
  filtro: FiltroTareas;
  /** Ordenadas con ordenarTareas: pendientes primero, luego por id ascendente. */
  tareas: TareaArriendo[];
  cursorSiguiente: string | null;
  /** Error de la carga inicial (fase "error"). */
  error: ErrorHttp | null;
  actualizando: boolean;
  errorActualizacion: ErrorHttp | null;
  cargandoMas: boolean;
  errorMas: ErrorHttp | null;
  /** id_usuario de quien usa la app (perfil propio); null si el perfil no lo entrega o fallo. */
  miIdUsuario: number | null;
  creando: boolean;
  operaciones: Readonly<Record<number, OperacionTarea>>;
  /** Mensaje del ultimo intento fallido de completar/asignar una tarea. */
  erroresTarea: Readonly<Record<number, string>>;
}

export const ESTADO_TAREAS_INICIAL: EstadoTareas = {
  fase: "cargando",
  filtro: "Todas",
  tareas: [],
  cursorSiguiente: null,
  error: null,
  actualizando: false,
  errorActualizacion: null,
  cargandoMas: false,
  errorMas: null,
  miIdUsuario: null,
  creando: false,
  operaciones: {},
  erroresTarea: {},
};

export interface ServiciosTareasControlador {
  listarTareas: (idArriendo: number, opciones?: OpcionesListarTareas) => Promise<ResultadoServicio<PaginaTareas>>;
  crearTarea: (
    idArriendo: number,
    datos: { titulo: string; descripcion?: string | null; idAsignado?: number | null },
  ) => Promise<ResultadoServicio<TareaArriendo>>;
  asignarTarea: (idArriendo: number, idTarea: number, idAsignado: number) => Promise<ResultadoServicio<TareaArriendo>>;
  completarTarea: (idArriendo: number, idTarea: number) => Promise<ResultadoServicio<TareaArriendo>>;
  /** id_usuario del perfil propio (null si el perfil no lo trae). */
  obtenerMiIdUsuario: () => Promise<ResultadoServicio<string | null>>;
}

export interface OpcionesControladorTareas {
  idArriendo: number;
  servicios: ServiciosTareasControlador;
  limite?: number;
  /** M4S3-D04: se llama cuando ESTE controlador detecta que ya no hay acceso. */
  alPerderAcceso?: () => void;
  /** M4S3-D04: si ya se sabe que no hay acceso (otra pantalla lo detecto), no se piden datos. */
  accesoBloqueado?: () => boolean;
}

export type ResultadoCrearTarea =
  | { aceptado: true }
  | { aceptado: false; motivo: "no_disponible" | "ocupado" | "invalido" | "error"; mensaje: string };

// ---------------------------------------------------------------------------
// Funciones puras
// ---------------------------------------------------------------------------

/** Pendientes primero y, dentro de cada grupo, por id ascendente (la API no define el orden). */
export function ordenarTareas(tareas: TareaArriendo[]): TareaArriendo[] {
  const rango = (tarea: TareaArriendo) => (tarea.estado === "Pendiente" ? 0 : 1);
  return [...tareas].sort((a, b) => rango(a) - rango(b) || a.idTarea - b.idTarea);
}

export function coincideConFiltro(tarea: TareaArriendo, filtro: FiltroTareas): boolean {
  return filtro === "Todas" || tarea.estado === filtro;
}

/** Une dos listas por idTarea; ante un repetido gana la version mas nueva (`nuevas`). */
export function fusionarTareas(actuales: TareaArriendo[], nuevas: TareaArriendo[]): TareaArriendo[] {
  const porId = new Map<number, TareaArriendo>();
  for (const tarea of actuales) porId.set(tarea.idTarea, tarea);
  for (const tarea of nuevas) porId.set(tarea.idTarea, tarea);
  return ordenarTareas([...porId.values()]);
}

function sinClave<T>(objeto: Readonly<Record<number, T>>, clave: number): Record<number, T> {
  const copia = { ...objeto };
  delete copia[clave];
  return copia;
}

// ---------------------------------------------------------------------------
// Controlador
// ---------------------------------------------------------------------------

export function crearControladorTareas(opciones: OpcionesControladorTareas) {
  const { idArriendo, servicios } = opciones;
  const limite = opciones.limite ?? LIMITE_TAREAS_POR_PAGINA;
  const { alPerderAcceso, accesoBloqueado } = opciones;

  let estado: EstadoTareas = ESTADO_TAREAS_INICIAL;
  let usuarioResuelto = false;
  // Cambia al desactivar (salir de la pantalla o cambiar de cuenta): descarta todo lo que viene en vuelo.
  let generacion = 0;
  // Cambia con cada lectura de la lista (primera pagina, filtro, actualizar): descarta lecturas viejas.
  let lectura = 0;
  let iniciando = false;
  const oyentes = new Set<() => void>();

  function suscribir(oyente: () => void) {
    oyentes.add(oyente);
    return () => {
      oyentes.delete(oyente);
    };
  }

  function obtenerEstado(): EstadoTareas {
    return estado;
  }

  function parchar(cambios: Partial<EstadoTareas>) {
    estado = { ...estado, ...cambios };
    oyentes.forEach((oyente) => oyente());
  }

  /** Sin acceso: se borra todo lo privado, tambien el id de usuario resuelto. */
  function perderAcceso() {
    usuarioResuelto = false;
    iniciando = false;
    estado = { ...ESTADO_TAREAS_INICIAL, fase: "sin_acceso", filtro: estado.filtro };
    oyentes.forEach((oyente) => oyente());
    alPerderAcceso?.(); // M4S3-D04: Mi arriendo y el chat se enteran
  }

  /**
   * M4S3-D04: otra pantalla detecto el retiro (o la app volvio del segundo plano y lo confirmo).
   * Borra tareas y mi id, y descarta toda respuesta en vuelo (lecturas y operaciones). No avisa de vuelta.
   */
  function revocar(): void {
    if (estado.fase === "sin_acceso") return;
    generacion += 1;
    lectura += 1;
    usuarioResuelto = false;
    iniciando = false;
    estado = { ...ESTADO_TAREAS_INICIAL, fase: "sin_acceso", filtro: estado.filtro };
    oyentes.forEach((oyente) => oyente());
  }

  // Contrato 1.4: quien no tiene acceso al arriendo recibe 403, no 404. Con la lista ya abierta, un
  // 404 tampoco puede significar "no existe": se trata como acceso perdido (igual que el chat).
  function perdioAcceso(error: ErrorHttp): boolean {
    if (error.codigo === "sin_permiso") return true;
    return error.estadoHttp === 404 && estado.fase === "listo";
  }

  /** El perfil entrega id_usuario como texto; null si no lo trae (se sigue sin saber cuales son "mias"). */
  function aplicarUsuario(idTexto: string | null) {
    const numero = idTexto === null ? null : Number(idTexto);
    usuarioResuelto = true;
    parchar({ miIdUsuario: numero !== null && Number.isSafeInteger(numero) && numero >= 1 ? numero : null });
  }

  /** El backend entrega id_usuario_actual en cada pagina: sirve si el perfil no trae id_usuario. */
  function aplicarUsuarioDeLista(idUsuarioActual: number | null) {
    if (typeof idUsuarioActual === "number" && estado.miIdUsuario === null) parchar({ miIdUsuario: idUsuarioActual });
  }

  /** Lee la primera pagina del filtro actual (y mi usuario, si aun no se conoce). */
  async function cargarPrimeraPagina(): Promise<void> {
    iniciando = true;
    const gen = generacion;
    const lect = ++lectura;
    parchar({
      fase: "cargando",
      error: null,
      tareas: [],
      cursorSiguiente: null,
      actualizando: false,
      errorActualizacion: null,
      cargandoMas: false,
      errorMas: null,
    });

    try {
      const [lista, usuario] = await Promise.all([
        servicios.listarTareas(idArriendo, { filtro: estado.filtro, limite }),
        usuarioResuelto ? Promise.resolve(null) : servicios.obtenerMiIdUsuario(),
      ]);
      if (gen !== generacion || lect !== lectura) return;

      // Un fallo del perfil no dice nada sobre el acceso a las tareas: solo impide marcar "las mias".
      if (usuario?.exito) aplicarUsuario(usuario.datos);

      if (lista.exito) {
        aplicarUsuarioDeLista(lista.datos.idUsuarioActual);
        parchar({
          fase: "listo",
          tareas: ordenarTareas(lista.datos.tareas),
          cursorSiguiente: lista.datos.siguienteCursor,
        });
      } else if (perdioAcceso(lista)) {
        perderAcceso();
      } else {
        parchar({ fase: "error", error: lista });
      }
    } finally {
      // Solo la lectura vigente libera el candado (desactivar o un cambio de filtro ya lo hicieron).
      if (gen === generacion && lect === lectura) iniciando = false;
    }
  }

  /** Primera carga y reintento tras un error. */
  async function iniciar(): Promise<void> {
    if (iniciando) return;
    // Acceso ya revocado: no se hace ninguna peticion; la pantalla muestra «sin acceso».
    if (accesoBloqueado?.()) {
      revocar();
      return;
    }
    await cargarPrimeraPagina();
  }

  /** Vuelve a pedir la primera pagina y reemplaza la lista (la pagina siguiente se reinicia). */
  async function actualizar(opciones: { silenciosa?: boolean } = {}): Promise<void> {
    const silenciosa = opciones.silenciosa === true;
    if (estado.fase !== "listo" || (estado.actualizando && !silenciosa)) return;
    const gen = generacion;
    const lect = ++lectura;
    // La relectura tras una mutacion es silenciosa: no muestra el indicador de «actualizando».
    parchar(silenciosa
      ? { cargandoMas: false, errorMas: null }
      : { actualizando: true, errorActualizacion: null, cargandoMas: false, errorMas: null });

    const [resultado, usuario] = await Promise.all([
      servicios.listarTareas(idArriendo, { filtro: estado.filtro, limite }),
      // Si el perfil fallo antes, se reintenta aqui para poder marcar "las mias".
      usuarioResuelto ? Promise.resolve(null) : servicios.obtenerMiIdUsuario(),
    ]);
    if (gen !== generacion || lect !== lectura) return;
    if (usuario?.exito) aplicarUsuario(usuario.datos);

    if (resultado.exito) {
      aplicarUsuarioDeLista(resultado.datos.idUsuarioActual);
      parchar({
        actualizando: false,
        tareas: ordenarTareas(resultado.datos.tareas),
        cursorSiguiente: resultado.datos.siguienteCursor,
      });
    } else if (perdioAcceso(resultado)) {
      perderAcceso();
    } else if (!silenciosa) {
      // Tras una mutacion ya se aplico la respuesta de la API; si la relectura falla no se avisa.
      parchar({ actualizando: false, errorActualizacion: resultado });
    }
  }

  /** Pide la pagina siguiente con el cursor actual; los elementos ya cargados no se pierden si falla. */
  async function cargarMas(): Promise<void> {
    const cursor = estado.cursorSiguiente;
    if (estado.fase !== "listo" || cursor === null || estado.cargandoMas || estado.actualizando) return;
    const gen = generacion;
    const lect = lectura;
    parchar({ cargandoMas: true, errorMas: null });

    const resultado = await servicios.listarTareas(idArriendo, { filtro: estado.filtro, cursor, limite });
    if (gen !== generacion || lect !== lectura) return;

    if (resultado.exito) {
      parchar({
        cargandoMas: false,
        tareas: fusionarTareas(estado.tareas, resultado.datos.tareas),
        cursorSiguiente: resultado.datos.siguienteCursor,
      });
    } else if (perdioAcceso(resultado)) {
      perderAcceso();
    } else {
      parchar({ cargandoMas: false, errorMas: resultado });
    }
  }

  /** Cambia el filtro (estado) y vuelve a la primera pagina: el cursor viejo no sirve con otro filtro. */
  async function cambiarFiltro(filtro: FiltroTareas): Promise<void> {
    if (estado.fase === "sin_acceso" || filtro === estado.filtro) return;
    estado = { ...estado, filtro };
    iniciando = false;
    await cargarPrimeraPagina();
  }

  /** Aplica la version que devolvio la API de una tarea; si ya no cumple el filtro, sale de la lista. */
  function aplicarTarea(tarea: TareaArriendo) {
    // Si mientras tanto se perdio el acceso, la tarea ya no debe volver a la memoria.
    if (estado.fase !== "listo") return;
    const sinLaTarea = estado.tareas.filter((existente) => existente.idTarea !== tarea.idTarea);
    parchar({
      tareas: coincideConFiltro(tarea, estado.filtro) ? ordenarTareas([...sinLaTarea, tarea]) : sinLaTarea,
    });
  }

  function mensajeDeFallo(error: ErrorHttp, porDefecto: string): string {
    if (error.codigo === "sin_permiso") return "No tienes permiso para hacer esto con la tarea.";
    if (error.estadoHttp === 404 || error.estadoHttp === 409) return "La tarea cambió. Actualizamos la lista.";
    if (error.estadoHttp === 422) return "No pudimos guardar el cambio. Revisa los datos e inténtalo otra vez.";
    if (error.codigo === "red" || error.codigo === "tiempo_agotado") return error.error;
    return porDefecto;
  }

  /** Crea una tarea. Cualquier integrante activo puede; nace Pendiente. Sin reintentos automaticos. */
  async function crear(datos: {
    titulo: string;
    descripcion?: string | null;
    idAsignado?: number | null;
  }): Promise<ResultadoCrearTarea> {
    if (estado.fase !== "listo") {
      return { aceptado: false, motivo: "no_disponible", mensaje: "Las tareas no están disponibles ahora." };
    }
    // Impide el doble envio mientras la peticion esta en curso (no hay Idempotency-Key en el cliente HTTP).
    if (estado.creando) return { aceptado: false, motivo: "ocupado", mensaje: "Ya estamos creando una tarea." };
    const gen = generacion;
    parchar({ creando: true });

    const resultado = await servicios.crearTarea(idArriendo, datos);
    if (gen !== generacion) {
      return { aceptado: false, motivo: "no_disponible", mensaje: "Las tareas no están disponibles ahora." };
    }
    parchar({ creando: false });

    if (resultado.exito) {
      aplicarTarea(resultado.datos);
      void actualizar({ silenciosa: true }); // releer tras la mutacion (ficha D03)
      return { aceptado: true };
    }
    if (resultado.codigo === "peticion_invalida") {
      return { aceptado: false, motivo: "invalido", mensaje: resultado.error };
    }
    // 403 puede ser "ya no eres integrante": se relee la lista, que lo confirma o lo descarta.
    if (resultado.codigo === "sin_permiso") void actualizar();
    return { aceptado: false, motivo: "error", mensaje: mensajeDeFallo(resultado, "No pudimos crear la tarea. Inténtalo otra vez.") };
  }

  function cerrarOperacion(idTarea: number, mensaje?: string) {
    if (estado.fase !== "listo") return;
    parchar({
      operaciones: sinClave(estado.operaciones, idTarea),
      erroresTarea: mensaje === undefined ? sinClave(estado.erroresTarea, idTarea) : { ...estado.erroresTarea, [idTarea]: mensaje },
    });
  }

  /** Falla de completar/asignar: se explica y se relee la lista (confirma acceso y asignacion reales). */
  function manejarFalloOperacion(idTarea: number, error: ErrorHttp, porDefecto: string) {
    const relectura = error.codigo === "sin_permiso" || error.estadoHttp === 404 || error.estadoHttp === 409 || error.estadoHttp === 422;
    cerrarOperacion(
      idTarea,
      error.codigo === "sin_permiso"
        ? "Solo quien tiene asignada la tarea puede completarla."
        : mensajeDeFallo(error, porDefecto),
    );
    if (relectura) void actualizar();
  }

  /** Completa una tarea Pendiente. La API solo lo permite al asignado activo; no se reabre. */
  async function completar(idTarea: number): Promise<void> {
    const tarea = estado.tareas.find((existente) => existente.idTarea === idTarea);
    if (estado.fase !== "listo" || !tarea || tarea.estado !== "Pendiente" || estado.operaciones[idTarea]) return;
    const gen = generacion;
    parchar({
      operaciones: { ...estado.operaciones, [idTarea]: "completando" },
      erroresTarea: sinClave(estado.erroresTarea, idTarea),
    });

    const resultado = await servicios.completarTarea(idArriendo, idTarea);
    if (gen !== generacion) return;

    if (resultado.exito) {
      aplicarTarea(resultado.datos);
      cerrarOperacion(idTarea);
      void actualizar({ silenciosa: true });
    } else {
      manejarFalloOperacion(idTarea, resultado, "No pudimos completar la tarea. Inténtalo otra vez.");
    }
  }

  /** Asigna o reasigna una tarea Pendiente a un integrante activo (cualquier integrante puede). */
  async function asignar(idTarea: number, idAsignado: number): Promise<void> {
    const tarea = estado.tareas.find((existente) => existente.idTarea === idTarea);
    if (estado.fase !== "listo" || !tarea || tarea.estado !== "Pendiente" || estado.operaciones[idTarea]) return;
    if (tarea.idAsignado === idAsignado) return;
    const gen = generacion;
    parchar({
      operaciones: { ...estado.operaciones, [idTarea]: "asignando" },
      erroresTarea: sinClave(estado.erroresTarea, idTarea),
    });

    const resultado = await servicios.asignarTarea(idArriendo, idTarea, idAsignado);
    if (gen !== generacion) return;

    if (resultado.exito) {
      aplicarTarea(resultado.datos);
      cerrarOperacion(idTarea);
      void actualizar({ silenciosa: true });
    } else {
      manejarFalloOperacion(idTarea, resultado, "No pudimos asignar la tarea. Inténtalo otra vez.");
    }
  }

  function descartarError(idTarea: number): void {
    if (estado.erroresTarea[idTarea] !== undefined) parchar({ erroresTarea: sinClave(estado.erroresTarea, idTarea) });
  }

  /** Al enfocar la pantalla: primera carga, o actualizacion si la lista ya estaba lista. */
  async function alEnfocar(): Promise<void> {
    if (estado.fase === "listo") await actualizar();
    else await iniciar();
  }

  /** Al salir de la pantalla o cambiar de cuenta: las respuestas en vuelo se descartan. */
  function desactivar(): void {
    generacion += 1;
    iniciando = false;
  }

  return {
    suscribir,
    obtenerEstado,
    alEnfocar,
    iniciar,
    actualizar,
    cargarMas,
    cambiarFiltro,
    crear,
    completar,
    asignar,
    descartarError,
    desactivar,
    revocar,
  };
}

export type ControladorTareas = ReturnType<typeof crearControladorTareas>;
