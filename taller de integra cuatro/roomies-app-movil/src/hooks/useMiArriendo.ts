import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useAccesoConvivencia } from "@/components/convivencia/ConvivenciaAccesoProvider";
import { useAuth } from "@/hooks/useAuth";
import { consultarMiArriendo } from "@/services/arriendosService";
import { crearAlmacenMiArriendo, estadoVisibleMiArriendo } from "@/stores/miArriendo";


export function useMiArriendo() {
  const { usuarioActual, provisionPerfil, reintentarProvisionPerfil } = useAuth();
  const identidadId = usuarioActual?.identidad.id ?? null;
  const perfilPreparado = provisionPerfil?.exito === true;
  const acceso = useAccesoConvivencia();
  const contexto = useMemo(() => ({
    identidadId,
    // La consulta viaja atada a la cuenta (identidadEsperada): si la sesión cambia en medio, no se envía.
    almacen: crearAlmacenMiArriendo(
      identidadId ? () => consultarMiArriendo(undefined, identidadId) : undefined,
      // M4S3-D04: lo que Mi arriendo descubre lo reciben el chat y las tareas.
      { alConfirmar: acceso.confirmar, alPerder: acceso.revocar },
    ),
  }), [identidadId, acceso]);
  const { almacen } = contexto;

  // M4S3-D04: si el chat o las tareas detectan el retiro, aqui tambien se borran los datos privados.
  useEffect(() => {
    const revocarSiCorresponde = () => {
      if (acceso.obtenerEstado() === "sin_acceso") almacen.revocar();
    };
    revocarSiCorresponde();
    return acceso.suscribir(revocarSiCorresponde);
  }, [acceso, almacen]);

  const estadoAlmacen = useSyncExternalStore(almacen.suscribir, almacen.obtenerEstado, almacen.obtenerEstado);

  useFocusEffect(useCallback(() => {
    if (!perfilPreparado) return;
    void almacen.recargar();
    // Al salir de la pantalla o cambiar de cuenta, la respuesta en vuelo se descarta.
    return () => almacen.invalidar();
  }, [almacen, perfilPreparado]));

  const estado = estadoVisibleMiArriendo(provisionPerfil, estadoAlmacen);

  const reintentar = useCallback(() => {
    if (perfilPreparado) void almacen.recargar({ mostrarCarga: true });
    else reintentarProvisionPerfil();
  }, [almacen, perfilPreparado, reintentarProvisionPerfil]);

  return { estado, reintentar };
}
