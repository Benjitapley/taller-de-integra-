import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { AppState } from "react-native";
import { useAuth } from "@/hooks/useAuth";
import { consultarMiArriendo } from "@/services/arriendosService";
import { crearAccesoConvivencia, type AccesoConvivencia } from "@/stores/accesoConvivencia";

// M4S3-D04 - un almacen de acceso por cuenta. Cambiar de cuenta o cerrar sesion crea uno nuevo (el anterior
// se limpia), asi una cuenta nueva nunca hereda el estado de la anterior. Al volver del segundo plano se
// vuelve a confirmar la pertenencia, porque un retiro pudo ocurrir mientras la app estaba dormida.

// Sin proveedor (pruebas o pantallas sueltas) existe un almacen inerte que nunca bloquea nada.
const ACCESO_SIN_PROVEEDOR: AccesoConvivencia = crearAccesoConvivencia();
const ConvivenciaAccesoContext = createContext<AccesoConvivencia>(ACCESO_SIN_PROVEEDOR);

export function useAccesoConvivencia(): AccesoConvivencia {
  return useContext(ConvivenciaAccesoContext);
}

export function ConvivenciaAccesoProvider({ children }: { children: ReactNode }) {
  const { usuarioActual } = useAuth();
  const identidadId = usuarioActual?.identidad.id ?? null;
  const acceso = useMemo(
    // La consulta viaja atada a la cuenta (identidadEsperada), igual que Mi arriendo.
    () => crearAccesoConvivencia(identidadId ? { verificar: () => consultarMiArriendo(undefined, identidadId) } : {}),
    [identidadId],
  );

  useEffect(() => () => acceso.limpiar(), [acceso]);

  useEffect(() => {
    const suscripcion = AppState.addEventListener("change", (siguiente) => {
      // Solo si ya se sabia algo: sin pertenencia conocida no hay nada que revisar.
      if (siguiente === "active" && acceso.obtenerEstado() !== "desconocido") void acceso.comprobar();
    });
    return () => suscripcion.remove();
  }, [acceso]);

  return <ConvivenciaAccesoContext.Provider value={acceso}>{children}</ConvivenciaAccesoContext.Provider>;
}
