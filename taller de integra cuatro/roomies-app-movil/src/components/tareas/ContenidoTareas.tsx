import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import AvisoChat from "@/components/chat/AvisoChat";
import MensajeArriendo from "@/components/convivencia/MensajeArriendo";
import AsignarTareaSheet from "@/components/tareas/AsignarTareaSheet";
import FormularioTareaSheet from "@/components/tareas/FormularioTareaSheet";
import TareaFila from "@/components/tareas/TareaFila";
import type { EstadoTareas, ResultadoCrearTarea } from "@/stores/tareasArriendo";
import type { IntegranteArriendoVista } from "@/types/Arriendo";
import type { FiltroTareas, TareaArriendo } from "@/types/Tarea";

// M4S3-D03 - cuerpo de la pantalla "Organización de la casa" (sin el encabezado, que pone la ruta).
// Es solo presentacion: el estado y las acciones llegan por props (hook useTareasArriendo).

export type PropsContenidoTareas = {
  estado: EstadoTareas;
  /** null = la API aun no entrega la lista de integrantes (no se inventan personas). */
  integrantes: IntegranteArriendoVista[] | null;
  /** Mi id_usuario (perfil o, si el perfil no lo trae, el integrante marcado como propio); null si no se conoce. */
  miIdUsuario: number | null;
  onReintentar: () => void;
  onActualizar: () => void;
  onCargarMas: () => void;
  onCambiarFiltro: (filtro: FiltroTareas) => void;
  onCompletar: (idTarea: number) => void;
  onAsignar: (idTarea: number, idUsuario: number) => void;
  onCrear: (datos: { titulo: string; descripcion?: string; idAsignado?: number }) => Promise<ResultadoCrearTarea>;
  onDescartarError: (idTarea: number) => void;
  onVolver: () => void;
  /** «Comprobar de nuevo» cuando se perdio el acceso (M4S3-D04): vuelve a confirmar la pertenencia. */
  onComprobarAcceso?: () => void;
};

const FILTROS: { valor: FiltroTareas; etiqueta: string }[] = [
  { valor: "Todas", etiqueta: "Todas" },
  { valor: "Pendiente", etiqueta: "Pendientes" },
  { valor: "Completada", etiqueta: "Completadas" },
];

function textoVacio(filtro: FiltroTareas): string {
  if (filtro === "Pendiente") return "No hay tareas pendientes.";
  if (filtro === "Completada") return "Todavía no hay tareas completadas.";
  return "Todavía no hay tareas. Crea la primera para organizar la casa.";
}

export default function ContenidoTareas({
  estado,
  integrantes,
  miIdUsuario,
  onReintentar,
  onActualizar,
  onCargarMas,
  onCambiarFiltro,
  onCompletar,
  onAsignar,
  onCrear,
  onDescartarError,
  onVolver,
  onComprobarAcceso,
}: PropsContenidoTareas) {
  const [creandoVisible, setCreandoVisible] = useState(false);
  const [idParaAsignar, setIdParaAsignar] = useState<number | null>(null);
  const tareaParaAsignar = estado.tareas.find((tarea) => tarea.idTarea === idParaAsignar) ?? null;

  if (estado.fase === "cargando") {
    return (
      <View style={styles.centro} accessibilityLiveRegion="polite">
        <ActivityIndicator color="#4F46E5" />
        <Text style={styles.texto}>Cargando tareas…</Text>
      </View>
    );
  }

  if (estado.fase === "error") {
    return (
      <MensajeArriendo
        icono="cloud-offline-outline"
        titulo="No pudimos cargar las tareas"
        texto={estado.error?.error ?? "Ocurrió un error inesperado."}
        esError
        accion={{ etiqueta: "Reintentar", onPress: onReintentar }}
      />
    );
  }

  if (estado.fase === "sin_acceso") {
    return (
      <MensajeArriendo
        icono="lock-closed-outline"
        titulo="Ya no tienes acceso a estas tareas"
        texto="Las tareas de este arriendo ya no están disponibles para tu cuenta."
        accion={onComprobarAcceso ? { etiqueta: "Comprobar de nuevo", onPress: onComprobarAcceso } : { etiqueta: "Volver", onPress: onVolver }}
        accionSecundaria={onComprobarAcceso ? { etiqueta: "Volver", onPress: onVolver } : undefined}
      />
    );
  }

  const personaDe = (idUsuario: number | null) =>
    idUsuario === null ? null : (integrantes?.find((integrante) => integrante.idUsuario === idUsuario) ?? null);

  function nombreAsignado(tarea: TareaArriendo): string | null {
    if (tarea.idAsignado === null) return null;
    if (tarea.idAsignado === miIdUsuario) return "Tú";
    // Si la lista no trae a la persona (o no hay lista) no se inventa un nombre.
    return personaDe(tarea.idAsignado)?.nombre ?? "Integrante";
  }

  const puedeAsignar = integrantes !== null && integrantes.length > 0;

  return (
    <View style={styles.pantalla}>
      {estado.errorActualizacion ? (
        <AvisoChat
          texto="No pudimos actualizar las tareas."
          accion={{ titulo: "Reintentar", onPress: onActualizar }}
        />
      ) : null}

      <View style={styles.filtros}>
        {FILTROS.map((filtro) => {
          const activo = filtro.valor === estado.filtro;
          return (
            <Pressable
              key={filtro.valor}
              style={[styles.chipFiltro, activo && styles.chipFiltroActivo]}
              onPress={() => onCambiarFiltro(filtro.valor)}
              accessibilityRole="button"
              accessibilityState={{ selected: activo }}
            >
              <Text style={[styles.chipFiltroTexto, activo && styles.chipFiltroTextoActivo]}>{filtro.etiqueta}</Text>
            </Pressable>
          );
        })}
      </View>

      {miIdUsuario === null ? (
        <Text style={styles.nota}>
          No pudimos identificar tu usuario, así que por ahora no puedes completar tareas desde la app.
        </Text>
      ) : null}
      {integrantes === null ? (
        <Text style={styles.nota}>
          La lista de integrantes todavía no está disponible: no se puede asignar ni reasignar tareas.
        </Text>
      ) : null}

      <FlatList
        data={estado.tareas}
        keyExtractor={(tarea) => String(tarea.idTarea)}
        contentContainerStyle={styles.lista}
        refreshing={estado.actualizando}
        onRefresh={onActualizar}
        ItemSeparatorComponent={() => <View style={styles.separador} />}
        ListEmptyComponent={<Text style={styles.vacio}>{textoVacio(estado.filtro)}</Text>}
        renderItem={({ item }) => {
          const persona = personaDe(item.idAsignado);
          return (
            <TareaFila
              tarea={item}
              nombreAsignado={nombreAsignado(item)}
              fotoAsignado={persona?.fotoUrl ?? null}
              puedeCompletar={miIdUsuario !== null && item.idAsignado === miIdUsuario}
              puedeAsignar={puedeAsignar}
              operacion={estado.operaciones[item.idTarea]}
              error={estado.erroresTarea[item.idTarea]}
              onCompletar={onCompletar}
              onAsignar={setIdParaAsignar}
              onDescartarError={onDescartarError}
            />
          );
        }}
        ListFooterComponent={
          <View style={styles.pie}>
            {estado.cargandoMas ? <ActivityIndicator color="#4F46E5" /> : null}
            {estado.errorMas ? (
              <Text style={styles.errorPie} accessibilityRole="alert">No pudimos cargar más tareas.</Text>
            ) : null}
            {estado.cursorSiguiente !== null && !estado.cargandoMas ? (
              <Pressable style={styles.botonMas} onPress={onCargarMas} accessibilityRole="button">
                <Text style={styles.botonMasTexto}>{estado.errorMas ? "Reintentar" : "Cargar más tareas"}</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />

      <Pressable style={styles.botonNueva} onPress={() => setCreandoVisible(true)} accessibilityRole="button">
        <Text style={styles.botonNuevaTexto}>Nueva tarea</Text>
      </Pressable>

      <FormularioTareaSheet
        visible={creandoVisible}
        integrantes={integrantes}
        miIdUsuario={miIdUsuario}
        enviando={estado.creando}
        onCancelar={() => setCreandoVisible(false)}
        onCrear={onCrear}
      />
      <AsignarTareaSheet
        visible={idParaAsignar !== null}
        tarea={tareaParaAsignar}
        integrantes={integrantes ?? []}
        miIdUsuario={miIdUsuario}
        onElegir={(idUsuario) => {
          if (idParaAsignar !== null) onAsignar(idParaAsignar, idUsuario);
          setIdParaAsignar(null);
        }}
        onCancelar={() => setIdParaAsignar(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: "#F9FAFB" },
  centro: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 24 },
  texto: { fontSize: 14, color: "#6B7280", textAlign: "center" },
  filtros: { flexDirection: "row", gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  chipFiltro: { borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 20, paddingVertical: 6, paddingHorizontal: 14, backgroundColor: "#fff" },
  chipFiltroActivo: { backgroundColor: "#4F46E5", borderColor: "#4F46E5" },
  chipFiltroTexto: { fontSize: 13, color: "#374151" },
  chipFiltroTextoActivo: { color: "#fff", fontWeight: "600" },
  nota: { fontSize: 12, color: "#92400E", backgroundColor: "#FFFBEB", borderRadius: 10, padding: 10, marginHorizontal: 16, marginTop: 10, lineHeight: 17 },
  lista: { padding: 16, paddingBottom: 96 },
  separador: { height: 10 },
  vacio: { fontSize: 14, color: "#6B7280", textAlign: "center", marginTop: 32 },
  pie: { alignItems: "center", gap: 8, paddingTop: 12 },
  errorPie: { fontSize: 12, color: "#B91C1C" },
  botonMas: { backgroundColor: "#EEF2FF", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  botonMasTexto: { color: "#4F46E5", fontSize: 13, fontWeight: "700" },
  botonNueva: {
    position: "absolute",
    right: 16,
    bottom: 24,
    backgroundColor: "#4F46E5",
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  botonNuevaTexto: { color: "#fff", fontSize: 14, fontWeight: "700" },
});
