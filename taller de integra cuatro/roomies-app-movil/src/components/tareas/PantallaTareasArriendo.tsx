import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import MensajeArriendo from "@/components/convivencia/MensajeArriendo";
import ContenidoTareas from "@/components/tareas/ContenidoTareas";
import { useAuth } from "@/hooks/useAuth";
import { useMiArriendo } from "@/hooks/useMiArriendo";
import { useTareasArriendo } from "@/hooks/useTareasArriendo";
import type { IntegranteArriendoVista } from "@/types/Arriendo";

// M4S3-D03 - tareas reales del arriendo (API de Convivencia). El encabezado nativo lo define _layout.
// El arriendo y los integrantes salen de Mi arriendo (D01); no se leen datos de demostración.

function volver() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)/mensajes");
}

function irABuscar() {
  router.dismissTo("/(tabs)/buscar");
}

function TareasConectadas({ idArriendo, integrantes }: { idArriendo: number; integrantes: IntegranteArriendoVista[] | null }) {
  const tareas = useTareasArriendo(idArriendo, integrantes);

  return (
    <View style={styles.raiz}>
      <ContenidoTareas
        estado={tareas.estado}
        integrantes={integrantes}
        miIdUsuario={tareas.miIdUsuario}
        onReintentar={tareas.reintentar}
        onActualizar={tareas.actualizar}
        onCargarMas={tareas.cargarMas}
        onCambiarFiltro={tareas.cambiarFiltro}
        onCompletar={tareas.completar}
        onAsignar={tareas.asignar}
        onCrear={tareas.crear}
        onDescartarError={tareas.descartarError}
        onVolver={volver}
        onComprobarAcceso={tareas.comprobarAcceso}
      />
    </View>
  );
}

function Estado({ children }: { children: React.ReactNode }) {
  return <View style={styles.raiz}>{children}</View>;
}

export default function PantallaTareasArriendo() {
  const { usuarioActual } = useAuth();
  const { estado, reintentar } = useMiArriendo();
  const identidadId = usuarioActual?.identidad.id ?? "sin-sesion";

  if (estado.tipo === "datos") {
    // key: al cambiar de cuenta o de arriendo se descarta todo el estado de tareas.
    return (
      <TareasConectadas
        key={`${identidadId}:${estado.arriendo.idArriendo}`}
        idArriendo={estado.arriendo.idArriendo}
        integrantes={estado.integrantes}
      />
    );
  }

  if (estado.tipo === "sin_pertenencia") {
    return (
      <Estado>
        <MensajeArriendo
          icono="home-outline"
          titulo="Todavía no tienes un arriendo activo"
          texto="Las tareas aparecen cuando perteneces a un arriendo."
          accion={{ etiqueta: "Ir a Buscar", onPress: irABuscar }}
        />
      </Estado>
    );
  }

  if (estado.tipo === "sin_permiso") {
    return (
      <Estado>
        <MensajeArriendo
          icono="lock-closed-outline"
          titulo="No tienes acceso a este arriendo"
          texto="Tu cuenta no tiene permiso para ver las tareas."
          esError
          accion={{ etiqueta: "Reintentar", onPress: reintentar }}
        />
      </Estado>
    );
  }

  if (estado.tipo === "error") {
    return (
      <Estado>
        <MensajeArriendo
          icono="cloud-offline-outline"
          titulo="No pudimos cargar tu arriendo"
          texto={estado.error.error}
          esError
          accion={{ etiqueta: "Reintentar", onPress: reintentar }}
        />
      </Estado>
    );
  }

  return (
    <Estado>
      <View style={styles.cargando} />
    </Estado>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: "#F9FAFB" },
  cargando: { flex: 1 },
});
