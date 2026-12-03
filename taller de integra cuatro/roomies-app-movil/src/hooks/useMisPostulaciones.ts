import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import {
  obtenerMisPostulaciones,
  type ResultadoMisPostulaciones,
} from "@/services/postulacionesService";
import type { ErrorHttp } from "@/types/Http";
import type { Postulacion } from "@/types/Postulacion";
import { unirPorId } from "@/utils/paginacionCursor";

export type EstadoCargaPostulaciones = "cargando" | "listo" | "error";

const obtenerPaginaPostulaciones = (cursor?: string | null) =>
  obtenerMisPostulaciones(undefined, cursor);

// Carga las postulaciones de la persona (GET /api/postulaciones/mias) cada vez
// que la pantalla vuelve a estar a la vista, para que el estado que decidió el
// arrendador se actualice sin reiniciar la app.
//
// La primera carga y "Reintentar" muestran el indicador de carga. Una recarga al
// volver a la pantalla conserva lo que ya se veía: si falla, no reemplaza una
// lista buena por un error.
export function useMisPostulaciones(
  obtener: (cursor?: string | null) => Promise<ResultadoMisPostulaciones> =
    obtenerPaginaPostulaciones,
) {
  const [estado, setEstado] = useState<EstadoCargaPostulaciones>("cargando");
  const [postulaciones, setPostulaciones] = useState<Postulacion[]>([]);
  const [error, setError] = useState<ErrorHttp | null>(null);
  const [siguienteCursor, setSiguienteCursor] = useState<string | null>(null);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorCargandoMas, setErrorCargandoMas] = useState(false);

  const tieneDatos = useRef(false);
  // Número de la última solicitud: una respuesta atrasada no pisa a una más nueva
  // ni actualiza la pantalla después de salir de ella.
  const solicitud = useRef(0);
  const cursoresVisitados = useRef(new Set<string>());
  const idsVistos = useRef(new Set<number>());

  const cargar = useCallback(
    async (mostrarCarga: boolean, cursor: string | null = null) => {
      const numero = ++solicitud.current;
      const cargarInicial = cursor === null;
      if (cargarInicial) {
        cursoresVisitados.current.clear();
        idsVistos.current.clear();
      }
      else if (cursor && cursoresVisitados.current.has(cursor)) {
        setSiguienteCursor(null);
        setCargandoMas(false);
        return;
      }
      if (cursor) cursoresVisitados.current.add(cursor);
      if (mostrarCarga && cargarInicial) {
        setEstado("cargando");
        setCargandoMas(false);
        setErrorCargandoMas(false);
      }
      if (!cargarInicial) {
        setCargandoMas(true);
        setErrorCargandoMas(false);
      }

      const resultado = await obtener(cursor);
      if (numero !== solicitud.current) return;

      if (resultado.exito) {
        tieneDatos.current = true;
        const idsNuevos = resultado.datos.filter((item) => !idsVistos.current.has(item.idPostulacion));
        resultado.datos.forEach((item) => idsVistos.current.add(item.idPostulacion));
        setPostulaciones((actuales) => cargarInicial
          ? resultado.datos
          : unirPorId(actuales, resultado.datos, (item) => item.idPostulacion));
        setSiguienteCursor(idsNuevos.length === 0 || resultado.siguienteCursor === cursor ||
          (resultado.siguienteCursor !== null && cursoresVisitados.current.has(resultado.siguienteCursor))
          ? null
          : resultado.siguienteCursor);
        setError(null);
        setEstado("listo");
        setCargandoMas(false);
        setErrorCargandoMas(false);
        return;
      }
      if (!cargarInicial && tieneDatos.current) {
        setCargandoMas(false);
        setErrorCargandoMas(true);
        setError(resultado);
        return;
      }
      if (tieneDatos.current) return;
      setError(resultado);
      setEstado("error");
      setCargandoMas(false);
    },
    [obtener],
  );

  useFocusEffect(
    useCallback(() => {
      void cargar(!tieneDatos.current);
      return () => {
        solicitud.current++;
      };
    }, [cargar]),
  );

  const reintentar = useCallback(() => {
    void cargar(true);
  }, [cargar]);

  const cargarMas = useCallback(() => {
    if (siguienteCursor && !cargandoMas) void cargar(false, siguienteCursor);
  }, [cargar, siguienteCursor, cargandoMas]);

  return { estado, postulaciones, error, reintentar, cargarMas, siguienteCursor, cargandoMas, errorCargandoMas };
}
