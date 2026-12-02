import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import AvatarIntegrante from "@/components/convivencia/AvatarIntegrante";
import type { IntegranteArriendoVista } from "@/types/Arriendo";
import type { TareaArriendo } from "@/types/Tarea";

// M4S3-D03 - elegir a quien se asigna (o reasigna) una tarea Pendiente. Solo se ofrecen integrantes
// activos del arriendo (la API responde 422 si el asignado no lo es).

type Props = {
  visible: boolean;
  tarea: TareaArriendo | null;
  integrantes: IntegranteArriendoVista[];
  miIdUsuario: number | null;
  onElegir: (idUsuario: number) => void;
  onCancelar: () => void;
};

export default function AsignarTareaSheet({ visible, tarea, integrantes, miIdUsuario, onElegir, onCancelar }: Props) {
  return (
    <Modal visible={visible && tarea !== null} animationType="slide" transparent onRequestClose={onCancelar}>
      <View style={styles.fondo}>
        <Pressable style={styles.areaCierre} onPress={onCancelar} accessibilityLabel="Cerrar" />
        <View style={styles.hoja}>
          <View style={styles.asa} />
          <Text style={styles.titulo}>{tarea?.idAsignado === null ? "Asignar tarea" : "Reasignar tarea"}</Text>
          {tarea ? <Text style={styles.subtitulo} numberOfLines={2}>{tarea.titulo}</Text> : null}

          <ScrollView style={styles.lista} keyboardShouldPersistTaps="handled">
            {integrantes.map((integrante) => {
              const actual = integrante.idUsuario === tarea?.idAsignado;
              const nombre = integrante.idUsuario === miIdUsuario || integrante.esPropio ? "Tú" : integrante.nombre;
              return (
                <Pressable
                  key={integrante.idUsuario}
                  style={[styles.fila, actual && styles.filaActual]}
                  disabled={actual}
                  onPress={() => onElegir(integrante.idUsuario)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: actual, disabled: actual }}
                >
                  <AvatarIntegrante nombre={integrante.nombre} fotoUrl={integrante.fotoUrl} tamano={32} />
                  <Text style={styles.nombre} numberOfLines={1}>{nombre}</Text>
                  {actual ? <Text style={styles.actual}>Asignada</Text> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <Pressable style={styles.botonCancelar} onPress={onCancelar} accessibilityRole="button">
            <Text style={styles.botonCancelarTexto}>Cancelar</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: "rgba(17, 24, 39, 0.4)", justifyContent: "flex-end" },
  areaCierre: { flex: 1 },
  hoja: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: "80%",
  },
  asa: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#D1D5DB", marginBottom: 14 },
  titulo: { fontSize: 20, fontWeight: "700", color: "#4F46E5" },
  subtitulo: { fontSize: 13, color: "#6B7280", marginTop: 4, marginBottom: 8 },
  lista: { marginTop: 4 },
  fila: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12 },
  filaActual: { backgroundColor: "#EEF2FF" },
  nombre: { flex: 1, fontSize: 15, color: "#111827" },
  actual: { fontSize: 12, fontWeight: "600", color: "#4F46E5" },
  botonCancelar: { backgroundColor: "#EEF2FF", borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 12 },
  botonCancelarTexto: { color: "#4F46E5", fontSize: 15, fontWeight: "700" },
});
