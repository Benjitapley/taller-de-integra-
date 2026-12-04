import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useAccesoConvivencia } from "@/components/convivencia/ConvivenciaAccesoProvider";
import { useAuth } from "@/hooks/useAuth";
import { crearServiciosChat } from "@/services/conversacionesService";
import { crearServiciosTareas } from "@/services/tareasService";
import { crearControladorTareas } from "@/stores/tareasArriendo";
import type { IntegranteArriendoVista } from "@/types/Arriendo";
import type { FiltroTareas } from "@/types/Tarea";

// M4S3-D03 - une el controlador de tareas con React. `idArriendo` viene de Mi arriendo (D01).
// Las peticiones viajan atadas a la cuenta (identidadEsperada), igual que Mi arriendo y el chat.
export function useTareasArriendo(idArriendo: number, integrantes: IntegranteArriendoVista[] | null) {
  const { usuarioActual } = useAuth();
  // Sin identidad se usa un valor que nunca coincide con una sesion: las peticiones fallan.
  const identidadId = usuarioActual?.identidad.id ?? "sin-sesion";

  const acceso = useAccesoConvivencia();

  const controlador = useMemo(
    () => crearControladorTareas({
      idArriendo,
      // M4S3-D04: el retiro detectado aqui lo reciben Mi arriendo y el chat; y si otra pantalla ya lo detecto,
      // las tareas no piden nada.
      alPerderAcceso: acceso.revocar,
      accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
      servicios: {
        ...crearServiciosTareas(identidadId),
        // Mi id_usuario sale del perfil propio, igual que en el chat.
        obtenerMiIdUsuario: crearServiciosChat(identidadId).obtenerMiIdUsuario,
      },
    }),
    [identidadId, idArriendo, acceso],
  );
  const estado = useSyncExternalStore(controlador.suscribir, controlador.obtenerEstado, controlador.obtenerEstado);

  useEffect(() => () => controlador.desactivar(), [controlador]);

  // M4S3-D04: revocacion recibida de otra pantalla o de una comprobacion: se borran las tareas; si se vuelve
  // a confirmar la pertenencia, se recargan.
  const estadoAcceso = useSyncExternalStore(acceso.suscribir, acceso.obtenerEstado, acceso.obtenerEstado);
  useEffect(() => {
    if (estadoAcceso === "sin_acceso") controlador.revocar();
    else if (estadoAcceso === "con_acceso" && controlador.obtenerEstado().fase === "sin_acceso") void controlador.iniciar();
  }, [estadoAcceso, controlador]);

  useFocusEffect(
    useCallback(() => {
      void controlador.alEnfocar();
    }, [controlador]),
  );

  // Si el perfil no entrega id_usuario, se usa el integrante que el servidor marque como propio (es_yo).
  const miIdUsuario = estado.miIdUsuario ?? integrantes?.find((integrante) => integrante.esPropio)?.idUsuario ?? null;

  return {
    estado,
    miIdUsuario,
    reintentar: controlador.iniciar,
    actualizar: controlador.actualizar,
    cargarMas: controlador.cargarMas,
    cambiarFiltro: (filtro: FiltroTareas) => void controlador.cambiarFiltro(filtro),
    completar: (idTarea: number) => void controlador.completar(idTarea),
    asignar: (idTarea: number, idUsuario: number) => void controlador.asignar(idTarea, idUsuario),
    crear: controlador.crear,
    descartarError: controlador.descartarError,
    comprobarAcceso: () => void acceso.comprobar(),
  };
}
