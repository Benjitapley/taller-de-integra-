
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAccesoConvivencia } from "@/components/convivencia/ConvivenciaAccesoProvider";
import { useAuth } from "@/hooks/useAuth";
import { crearServiciosChat } from "@/services/conversacionesService";
import { crearControladorChat } from "@/stores/chatArriendo";

export function useChatArriendo(idConversacion: string | null = null) {
  const { usuarioActual } = useAuth();

  // Sin identidad se usa un valor que nunca coincide con una sesión.
  const identidadId = usuarioActual?.identidad.id ?? "sin-sesion";

  const acceso = useAccesoConvivencia();

  const controlador = useMemo(
    () =>
      crearControladorChat({
        servicios: crearServiciosChat(identidadId),
        idConversacionInicial: idConversacion,
        // M4S3-D04: el retiro detectado aquí lo reciben Mi arriendo y las tareas.
        alPerderAcceso: acceso.revocar,
        accesoBloqueado: () => acceso.obtenerEstado() === "sin_acceso",
      }),
    [identidadId, idConversacion, acceso],
  );

  const estado = useSyncExternalStore(
    controlador.suscribir,
    controlador.obtenerEstado,
    controlador.obtenerEstado,
  );

  const estadoAcceso = useSyncExternalStore(
    acceso.suscribir,
    acceso.obtenerEstado,
    acceso.obtenerEstado,
  );

  // El borrador queda asociado al estado de acceso.
  const [borrador, setBorrador] = useState({
    texto: "",
    estadoAcceso,
  });

  // Al perder el acceso o quedar sin sesión, se elimina el borrador.
  // Esta actualización condicional ocurre durante el render, no en un efecto.
  if (borrador.estadoAcceso !== estadoAcceso) {
    setBorrador({
      texto: estadoAcceso === "con_acceso" ? borrador.texto : "",
      estadoAcceso,
    });
  }

  const texto = borrador.texto;

  const cambiarTexto = useCallback((nuevoTexto: string) => {
    setBorrador((actual) => ({
      ...actual,
      texto: nuevoTexto,
    }));
  }, []);

  useEffect(() => () => controlador.desactivar(), [controlador]);

  // M4S3-D04: la revocación compartida limpia mensajes y envíos en vuelo.
  // Si se vuelve a confirmar la pertenencia, se recarga el chat.
  useEffect(() => {
    if (estadoAcceso === "sin_acceso") {
      controlador.revocar();
    } else if (
      estadoAcceso === "con_acceso" &&
      controlador.obtenerEstado().fase === "sin_acceso"
    ) {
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

    // El campo solo se limpia si el mensaje fue aceptado.
    if (resultado.aceptado) {
      setBorrador((actual) => ({
        ...actual,
        texto: "",
      }));
    }

    return resultado;
  }, [controlador, texto]);

  return {
    estado,
    texto,
    cambiarTexto,
    enviar,
    reintentarEnvio: controlador.reintentar,
    descartarEnvio: controlador.descartar,
    actualizar: controlador.actualizar,
    cargarAnteriores: controlador.cargarAnteriores,
    reintentarCarga: controlador.iniciar,
    /** «Comprobar de nuevo» vuelve a confirmar la pertenencia con la API. */
    comprobarAcceso: () => void acceso.comprobar(),
  };
}
