import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAccesoConvivencia } from "@/components/convivencia/ConvivenciaAccesoProvider";
import { useAuth } from "@/hooks/useAuth";
import { crearServiciosChat } from "@/services/conversacionesService";
import { crearControladorChat } from "@/stores/chatArriendo";


export function useChatArriendo(idConversacion: string | null = null) {
  const { usuarioActual } = useAuth();
  // Sin identidad se usa un valor que nunca coincide con una sesion: las peticiones fallan.
  const identidadId = usuarioActual?.identidad.id ?? "sin-sesion";

  const acceso = useAccesoConvivencia();

  const controlador = useMemo(
    () => crearControladorChat({
      servicios: crearServiciosChat(identidadId),
      idConversacionInicial: idConversacion,
      // M4S3-D04: el retiro detectado aqui lo reciben Mi arriendo y las tareas; y si otra pantalla ya lo detecto,
      // este chat no pide nada.
      alPerderAcceso: acceso.revocar,
      accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
    }),
    [identidadId, idConversacion, acceso],
  );
  const estado = useSyncExternalStore(controlador.suscribir, controlador.obtenerEstado, controlador.obtenerEstado);
  const [texto, setTexto] = useState("");

  useEffect(() => () => controlador.desactivar(), [controlador]);

  // M4S3-D04: revocacion recibida de otra pantalla o de una comprobacion (p. ej. al volver del segundo plano):
  // se borran mensajes, borrador y envios en vuelo. Si se vuelve a confirmar la pertenencia, se recarga.
  const estadoAcceso = useSyncExternalStore(acceso.suscribir, acceso.obtenerEstado, acceso.obtenerEstado);
  useEffect(() => {
    if (estadoAcceso === "sin_acceso") {
      controlador.revocar();
      setTexto("");
    } else if (estadoAcceso === "con_acceso" && controlador.obtenerEstado().fase === "sin_acceso") {
      void controlador.iniciar();
    }
  }, [estadoAcceso, controlador]);

  useFocusEffect(
    useCallback(() => {
      void controlador.alEnfocar();
    }, [controlador]),
  );

  const enviar = useCallback(() => {
    const resultado = controlador.enviar(texto);
    // El campo solo se limpia si el mensaje fue aceptado; si no, el texto no se pierde.
    if (resultado.aceptado) setTexto("");
    return resultado;
  }, [controlador, texto]);

  return {
    estado,
    texto,
    cambiarTexto: setTexto,
    enviar,
    reintentarEnvio: controlador.reintentar,
    descartarEnvio: controlador.descartar,
    actualizar: controlador.actualizar,
    cargarAnteriores: controlador.cargarAnteriores,
    reintentarCarga: controlador.iniciar,
    /** «Comprobar de nuevo» en la pantalla de acceso perdido: vuelve a confirmar la pertenencia con la API. */
    comprobarAcceso: () => void acceso.comprobar(),
  };
}
