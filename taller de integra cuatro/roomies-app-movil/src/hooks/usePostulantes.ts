import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { generarClave } from "@/utils/claveIdempotencia";
import {
  consultarCuposAviso,
  decidirPostulacion,
  esResultadoAmbiguo,
  listarPostulantes,
  obtenerPostulante,
  type CuposAviso,
  type DecisionDueno,
  type OpcionesPostulantes,
  type ResultadoCuposAviso,
  type ResultadoDecision,
  type ResultadoPostulante,
  type ResultadoPostulantes,
  type SolicitudDecision,
} from "@/services/postulacionesService";
import { mensajeDeDecision, mensajeDeError } from "@/types/erroresServidor";
import type { ErrorHttp } from "@/types/Http";
import type { EstadoPostulacion, Postulante } from "@/types/Postulacion";

export type EstadoCargaPostulantes = "cargando" | "listo" | "error";

/** Lo que la pantalla muestra al terminar una decisión. */
export type ResultadoAccion =
  | { exito: true; pendiente: boolean }
  | { exito: false; mensaje: string };

type Listar = (id: number, opciones?: OpcionesPostulantes) => Promise<ResultadoPostulantes>;
type Decidir = (id: number, solicitud: SolicitudDecision) => Promise<ResultadoDecision>;
type Consultar = (id: number) => Promise<ResultadoPostulante>;
type ConsultarCupos = (id: number) => Promise<ResultadoCuposAviso>;

/** Tras un 202 se consulta cada 2 s, hasta 8 veces, antes de dejar la espera al arrendador. */
const INTERVALO_CONSULTA_MS = 2000;
const MAX_CONSULTAS = 8;

const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Postulantes de un aviso del arrendador, con filtro por estado, cursor y decisión.
//
// - Lo que se ve es lo que dice el servidor: tras decidir se vuelve a leer la lista y los
//   cupos; la fila nunca se cambia a mano.
// - `decidir` ignora un segundo toque mientras hay una decisión en curso (el ref lo bloquea
//   antes del re-render).
// - La clave de Idempotency-Key de una aceptación se conserva mientras el resultado sea
//   incierto (corte, timeout): reintentar usa la misma y no incorpora dos veces. Se olvida
//   cuando el servidor da una respuesta definitiva.
// - Si el servidor aún no confirma el ingreso (202), la postulación queda "en confirmación"
//   y se consulta su estado real; no se muestra Aceptada hasta que el servidor la informe.
export function usePostulantes(
  idPublicacion: number,
  listar: Listar = listarPostulantes,
  decidirEnServidor: Decidir = decidirPostulacion,
  consultar: Consultar = obtenerPostulante,
  consultarCupos: ConsultarCupos = consultarCuposAviso,
) {
  const [estado, setEstado] = useState<EstadoCargaPostulantes>("cargando");
  const [postulantes, setPostulantes] = useState<Postulante[]>([]);
  const [error, setError] = useState<ErrorHttp | null>(null);
  const [filtro, setFiltro] = useState<EstadoPostulacion | null>(null);
  const [siguienteCursor, setSiguienteCursor] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorMas, setErrorMas] = useState<ErrorHttp | null>(null);
  const [cupos, setCupos] = useState<CuposAviso | null>(null);
  const [idProcesando, setIdProcesando] = useState<number | null>(null);
  const [enConfirmacion, setEnConfirmacion] = useState<number[]>([]);

  const tieneDatos = useRef(false);
  const procesandoRef = useRef(false);
  const masEnCurso = useRef(false);
  const solicitud = useRef(0);
  const montado = useRef(true);
  const filtroRef = useRef<EstadoPostulacion | null>(null);
  const claves = useRef(new Map<number, string>());

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const leerCupos = useCallback(async () => {
    const resultado = await consultarCupos(idPublicacion);
    if (!montado.current || !resultado.exito) return;
    setCupos(resultado.datos);
  }, [consultarCupos, idPublicacion]);

  const cargar = useCallback(
    async (mostrarCarga: boolean) => {
      const numero = ++solicitud.current;
      if (mostrarCarga) setEstado("cargando");

      const opciones: OpcionesPostulantes = filtroRef.current ? { estado: filtroRef.current } : {};
      const resultado = await listar(idPublicacion, opciones);
      if (numero !== solicitud.current) return;

      if (resultado.exito) {
        tieneDatos.current = true;
        // El servidor puede ignorar el filtro: se aplica también aquí.
        const items = filtroRef.current
          ? resultado.datos.items.filter((p) => p.estado === filtroRef.current)
          : resultado.datos.items;
        setPostulantes(items);
        setSiguienteCursor(resultado.datos.siguienteCursor);
        setError(null);
        setErrorMas(null);
        setEstado("listo");
        return;
      }
      // Una recarga fallida no reemplaza una lista buena por un error.
      if (tieneDatos.current && !mostrarCarga) return;
      setError(resultado);
      setEstado("error");
    },
    [listar, idPublicacion],
  );

  useFocusEffect(
    useCallback(() => {
      void cargar(!tieneDatos.current);
      void leerCupos();
      return () => {
        solicitud.current++;
      };
    }, [cargar, leerCupos]),
  );

  const reintentar = useCallback(() => {
    tieneDatos.current = false;
    void cargar(true);
    void leerCupos();
  }, [cargar, leerCupos]);

  const actualizar = useCallback(() => {
    void cargar(false);
    void leerCupos();
  }, [cargar, leerCupos]);

  const cambiarFiltro = useCallback(
    (nuevo: EstadoPostulacion | null) => {
      filtroRef.current = nuevo;
      setFiltro(nuevo);
      tieneDatos.current = false;
      void cargar(true);
    },
    [cargar],
  );

  const cargarMas = useCallback(async () => {
    if (!siguienteCursor || masEnCurso.current) return;
    masEnCurso.current = true;
    setCargandoMas(true);
    setErrorMas(null);
    const numero = solicitud.current;

    const opciones: OpcionesPostulantes = { cursor: siguienteCursor };
    if (filtroRef.current) opciones.estado = filtroRef.current;
    const resultado = await listar(idPublicacion, opciones);

    masEnCurso.current = false;
    setCargandoMas(false);
    if (numero !== solicitud.current) return;

    if (!resultado.exito) {
      setErrorMas(resultado);
      return;
    }
    setPostulantes((actuales) => {
      const conocidos = new Set(actuales.map((p) => p.idPostulacion));
      const nuevos = resultado.datos.items.filter(
        (p) => !conocidos.has(p.idPostulacion) && (!filtroRef.current || p.estado === filtroRef.current),
      );
      return [...actuales, ...nuevos];
    });
    setSiguienteCursor(resultado.datos.siguienteCursor);
  }, [listar, idPublicacion, siguienteCursor]);

  // Consulta el estado real hasta que el servidor confirme o rechace el ingreso.
  const esperarConfirmacion = useCallback(
    async (idPostulacion: number): Promise<ResultadoAccion> => {
      for (let intento = 0; intento < MAX_CONSULTAS; intento++) {
        await dormir(INTERVALO_CONSULTA_MS);
        if (!montado.current) return { exito: true, pendiente: true };
        const consulta = await consultar(idPostulacion);
        if (!consulta.exito) continue; // un fallo de lectura no cambia lo que se sabe
        const p = consulta.datos;
        if (p.estado === "Aceptada") return { exito: true, pendiente: false };
        if (!p.incorporacionPendiente) {
          const codigo = p.operacion?.codigoError;
          return {
            exito: false,
            mensaje: codigo
              ? mensajeDeDecision({
                exito: false,
                codigo: "http",
                error: "No se pudo confirmar el ingreso. La postulación sigue como estaba.",
                estadoHttp: 409,
                codigoServidor: codigo.toLowerCase(),
              })
              : "No se pudo confirmar el ingreso. La postulación sigue como estaba.",
          };
        }
      }
      return { exito: true, pendiente: true };
    },
    [consultar],
  );

  /** Aplica una decisión del dueño. Devuelve null si ya hay otra en curso. */
  const decidir = useCallback(
    async (postulante: Postulante, decision: DecisionDueno, motivo?: string): Promise<ResultadoAccion | null> => {
      if (procesandoRef.current) return null;
      procesandoRef.current = true;
      setIdProcesando(postulante.idPostulacion);

      let clave: string | undefined;
      if (decision === "Aceptada") {
        clave = claves.current.get(postulante.idPostulacion) ?? generarClave();
        claves.current.set(postulante.idPostulacion, clave);
      }

      const resultado = await decidirEnServidor(postulante.idPostulacion, {
        desde: postulante.estado,
        decision,
        ...(motivo ? { motivo } : {}),
        ...(clave ? { clave } : {}),
      });

      let accion: ResultadoAccion;
      if (!resultado.exito) {
        // Con un resultado incierto se conserva la clave para reintentar sin duplicar.
        if (!esResultadoAmbiguo(resultado)) claves.current.delete(postulante.idPostulacion);
        accion = {
          exito: false,
          mensaje: resultado.codigo === "peticion_invalida"
            ? resultado.error
            : mensajeDeDecision(resultado, decision),
        };
      } else if (resultado.pendiente) {
        procesandoRef.current = false;
        setIdProcesando(null);
        setEnConfirmacion((ids) => [...ids, postulante.idPostulacion]);
        accion = await esperarConfirmacion(postulante.idPostulacion);
        if (montado.current) setEnConfirmacion((ids) => ids.filter((id) => id !== postulante.idPostulacion));
        if (!accion.exito || !accion.pendiente) claves.current.delete(postulante.idPostulacion);
        if (montado.current) {
          void cargar(false);
          void leerCupos();
        }
        return accion;
      } else {
        claves.current.delete(postulante.idPostulacion);
        accion = { exito: true, pendiente: false };
      }

      procesandoRef.current = false;
      if (montado.current) {
        setIdProcesando(null);
        void cargar(false);
        void leerCupos();
      }
      return accion;
    },
    [decidirEnServidor, esperarConfirmacion, cargar, leerCupos],
  );

  return {
    estado,
    postulantes,
    error,
    mensajeError: error ? mensajeDeError(error) : null,
    filtro,
    cambiarFiltro,
    reintentar,
    actualizar,
    hayMas: siguienteCursor !== null,
    cargandoMas,
    errorMas,
    cargarMas,
    cupos,
    idProcesando,
    enConfirmacion,
    decidir,
  };
}
