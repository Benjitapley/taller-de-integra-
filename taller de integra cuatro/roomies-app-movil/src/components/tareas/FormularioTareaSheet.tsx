import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import AvatarIntegrante from "@/components/convivencia/AvatarIntegrante";
import type { ResultadoCrearTarea } from "@/stores/tareasArriendo";
import { LARGO_DESCRIPCION_TAREA_MAXIMO, LARGO_TITULO_TAREA_MAXIMO } from "@/types/api/TareasDto";
import type { IntegranteArriendoVista } from "@/types/Arriendo";
import { normalizarDescripcionTarea, normalizarTituloTarea } from "@/utils/tareasTexto";

// M4S3-D03 - formulario "Nueva tarea" con los campos del contrato: titulo (1-120), descripcion
// opcional (<= 1000) y asignado opcional (integrante activo). No hay fecha limite (decision D04).
// El formulario de demostracion (NuevaTareaSheet) no se toca: sigue sirviendo al dashboard demo.

type Props = {
  visible: boolean;
  /** null = la API aun no entrega la lista de integrantes: la tarea se crea sin asignar. */
  integrantes: IntegranteArriendoVista[] | null;
  miIdUsuario: number | null;
  /** Una creacion esta en curso: impide el doble envio. */
  enviando: boolean;
  onCancelar: () => void;
  onCrear: (datos: { titulo: string; descripcion?: string; idAsignado?: number }) => Promise<ResultadoCrearTarea>;
};

export default function FormularioTareaSheet({ visible, integrantes, miIdUsuario, enviando, onCancelar, onCrear }: Props) {
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [idAsignado, setIdAsignado] = useState<number | null>(null);
  const [intento, setIntento] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const tituloLimpio = normalizarTituloTarea(titulo);
  const descripcionLimpia = normalizarDescripcionTarea(descripcion);
  const errorTitulo = tituloLimpio === null ? "Escribe un título de hasta 120 caracteres." : null;
  const errorDescripcion = descripcionLimpia === null ? "La descripción no puede superar los 1000 caracteres." : null;

  function reiniciar() {
    setTitulo("");
    setDescripcion("");
    setIdAsignado(null);
    setIntento(false);
    setErrorServidor(null);
  }

  function cancelar() {
    if (enviando) return;
    reiniciar();
    onCancelar();
  }

  async function crear() {
    setIntento(true);
    setErrorServidor(null);
    if (enviando || tituloLimpio === null || descripcionLimpia === null) return;

    const resultado = await onCrear({
      titulo: tituloLimpio,
      ...(descripcionLimpia === undefined ? {} : { descripcion: descripcionLimpia }),
      ...(idAsignado === null ? {} : { idAsignado }),
    });
    if (resultado.aceptado) {
      reiniciar();
      onCancelar();
    } else {
      // Lo escrito no se pierde: la persona corrige o reintenta.
      setErrorServidor(resultado.mensaje);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={cancelar}>
      <KeyboardAvoidingView style={styles.fondo} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={styles.areaCierre} onPress={cancelar} accessibilityLabel="Cerrar" />
        <View style={styles.hoja}>
          <View style={styles.asa} />
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.titulo}>Nueva tarea</Text>
            <Text style={styles.subtitulo}>Cualquier integrante puede crearla y asignarla.</Text>

            <Text style={styles.etiqueta}>Título</Text>
            <TextInput
              value={titulo}
              onChangeText={setTitulo}
              maxLength={LARGO_TITULO_TAREA_MAXIMO}
              placeholder="Ej. Aseo de la cocina"
              placeholderTextColor="#9CA3AF"
              editable={!enviando}
              style={[styles.input, intento && errorTitulo !== null && styles.inputError]}
            />
            {intento && errorTitulo !== null ? <Text style={styles.textoError}>{errorTitulo}</Text> : null}

            <Text style={styles.etiqueta}>
              Descripción <Text style={styles.opcional}>(opcional)</Text>
            </Text>
            <TextInput
              value={descripcion}
              onChangeText={setDescripcion}
              maxLength={LARGO_DESCRIPCION_TAREA_MAXIMO}
              placeholder="Detalles de la tarea"
              placeholderTextColor="#9CA3AF"
              multiline
              editable={!enviando}
              style={[styles.input, styles.inputMultilinea, intento && errorDescripcion !== null && styles.inputError]}
            />
            {intento && errorDescripcion !== null ? <Text style={styles.textoError}>{errorDescripcion}</Text> : null}

            <Text style={styles.etiqueta}>
              Asignar a <Text style={styles.opcional}>(opcional)</Text>
            </Text>
            {integrantes === null ? (
              <Text style={styles.nota}>
                La lista de integrantes todavía no está disponible. La tarea se creará sin asignar.
              </Text>
            ) : (
              <View style={styles.filaChips}>
                <Pressable
                  style={[styles.chip, idAsignado === null && styles.chipActivo]}
                  onPress={() => setIdAsignado(null)}
                  disabled={enviando}
                  accessibilityRole="button"
                  accessibilityState={{ selected: idAsignado === null }}
                >
                  <Text style={[styles.chipTexto, idAsignado === null && styles.chipTextoActivo]}>Sin asignar</Text>
                </Pressable>
                {integrantes.map((integrante) => {
                  const activo = integrante.idUsuario === idAsignado;
                  const nombre = integrante.idUsuario === miIdUsuario || integrante.esPropio ? "Tú" : integrante.nombre;
                  return (
                    <Pressable
                      key={integrante.idUsuario}
                      style={[styles.chip, activo && styles.chipActivo]}
                      onPress={() => setIdAsignado(integrante.idUsuario)}
                      disabled={enviando}
                      accessibilityRole="button"
                      accessibilityState={{ selected: activo }}
                    >
                      <AvatarIntegrante nombre={integrante.nombre} fotoUrl={integrante.fotoUrl} tamano={22} />
                      <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>{nombre}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {errorServidor !== null ? (
              <Text style={styles.errorServidor} accessibilityRole="alert">{errorServidor}</Text>
            ) : null}

            <Pressable
              style={[styles.botonCrear, enviando && styles.botonDeshabilitado]}
              onPress={() => void crear()}
              disabled={enviando}
              accessibilityRole="button"
              accessibilityState={{ disabled: enviando }}
            >
              <Text style={styles.botonCrearTexto}>{enviando ? "Creando…" : "Crear tarea"}</Text>
            </Pressable>
            <Pressable style={styles.botonCancelar} onPress={cancelar} disabled={enviando} accessibilityRole="button">
              <Text style={styles.botonCancelarTexto}>Cancelar</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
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
    maxHeight: "90%",
  },
  asa: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "#D1D5DB", marginBottom: 14 },
  titulo: { fontSize: 22, fontWeight: "700", color: "#4F46E5" },
  subtitulo: { fontSize: 13, color: "#6B7280", marginTop: 4, marginBottom: 6 },
  etiqueta: { fontSize: 13, fontWeight: "700", color: "#111827", marginTop: 14, marginBottom: 6 },
  opcional: { fontWeight: "400", color: "#6B7280" },
  input: {
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#111827",
  },
  inputMultilinea: { minHeight: 88, textAlignVertical: "top" },
  inputError: { borderColor: "#DC2626" },
  textoError: { fontSize: 12, color: "#DC2626", marginTop: 4 },
  nota: { fontSize: 13, color: "#6B7280", lineHeight: 18 },
  filaChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    borderRadius: 20,
    paddingVertical: 6,
    paddingLeft: 8,
    paddingRight: 12,
  },
  chipActivo: { backgroundColor: "#4F46E5", borderColor: "#4F46E5" },
  chipTexto: { fontSize: 13, color: "#374151" },
  chipTextoActivo: { color: "#fff", fontWeight: "600" },
  errorServidor: { fontSize: 13, color: "#B91C1C", backgroundColor: "#FEF2F2", borderRadius: 10, padding: 10, marginTop: 14 },
  botonCrear: { backgroundColor: "#4F46E5", borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 22 },
  botonCrearTexto: { color: "#fff", fontSize: 15, fontWeight: "700" },
  botonDeshabilitado: { opacity: 0.6 },
  botonCancelar: { backgroundColor: "#EEF2FF", borderRadius: 14, paddingVertical: 14, alignItems: "center", marginTop: 10 },
  botonCancelarTexto: { color: "#4F46E5", fontSize: 15, fontWeight: "700" },
});
