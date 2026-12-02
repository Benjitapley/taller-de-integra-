import { Pressable, StyleSheet, Text, View } from "react-native";
import AvatarIntegrante from "@/components/convivencia/AvatarIntegrante";
import type { OperacionTarea } from "@/stores/tareasArriendo";
import type { TareaArriendo } from "@/types/Tarea";

// M4S3-D03 - una tarea de la lista. No hay botones de borrar, editar ni reabrir: no existen en el contrato.

type Props = {
  tarea: TareaArriendo;
  /** Nombre a mostrar de quien la tiene asignada; null si no esta asignada. */
  nombreAsignado: string | null;
  fotoAsignado: string | null;
  /** Solo quien la tiene asignada la completa (la API tambien lo exige). */
  puedeCompletar: boolean;
  /** Hay lista de integrantes activos para elegir a quien asignarla. */
  puedeAsignar: boolean;
  operacion?: OperacionTarea;
  error?: string;
  onCompletar: (idTarea: number) => void;
  onAsignar: (idTarea: number) => void;
  onDescartarError: (idTarea: number) => void;
};

export default function TareaFila({
  tarea,
  nombreAsignado,
  fotoAsignado,
  puedeCompletar,
  puedeAsignar,
  operacion,
  error,
  onCompletar,
  onAsignar,
  onDescartarError,
}: Props) {
  const completada = tarea.estado === "Completada";
  const ocupada = operacion !== undefined;

  return (
    <View style={styles.tarjeta}>
      <View style={styles.filaSuperior}>
        <View style={styles.textos}>
          <Text style={[styles.titulo, completada && styles.tituloCompletada]}>{tarea.titulo}</Text>
          {tarea.descripcion ? <Text style={styles.descripcion}>{tarea.descripcion}</Text> : null}
        </View>
        <View style={[styles.insignia, completada ? styles.insigniaCompletada : styles.insigniaPendiente]}>
          <Text style={[styles.insigniaTexto, completada ? styles.insigniaTextoCompletada : styles.insigniaTextoPendiente]}>
            {completada ? "Completada" : "Pendiente"}
          </Text>
        </View>
      </View>

      <View style={styles.filaAsignado}>
        {nombreAsignado === null ? (
          <Text style={styles.sinAsignar}>Sin asignar</Text>
        ) : (
          <>
            <AvatarIntegrante nombre={nombreAsignado} fotoUrl={fotoAsignado} tamano={24} />
            <Text style={styles.asignado} numberOfLines={1}>{nombreAsignado}</Text>
          </>
        )}
      </View>

      {error ? (
        <Pressable
          onPress={() => onDescartarError(tarea.idTarea)}
          accessibilityRole="alert"
          accessibilityHint="Toca para cerrar el aviso"
        >
          <Text style={styles.error}>{error}</Text>
        </Pressable>
      ) : null}

      {!completada && (puedeCompletar || puedeAsignar) ? (
        <View style={styles.acciones}>
          {puedeCompletar ? (
            <Pressable
              style={[styles.botonPrincipal, ocupada && styles.botonDeshabilitado]}
              disabled={ocupada}
              onPress={() => onCompletar(tarea.idTarea)}
              accessibilityRole="button"
              accessibilityState={{ disabled: ocupada }}
            >
              <Text style={styles.botonPrincipalTexto}>
                {operacion === "completando" ? "Guardando…" : "Marcar como completada"}
              </Text>
            </Pressable>
          ) : null}
          {puedeAsignar ? (
            <Pressable
              style={[styles.botonSecundario, ocupada && styles.botonDeshabilitado]}
              disabled={ocupada}
              onPress={() => onAsignar(tarea.idTarea)}
              accessibilityRole="button"
              accessibilityState={{ disabled: ocupada }}
            >
              <Text style={styles.botonSecundarioTexto}>
                {operacion === "asignando" ? "Guardando…" : tarea.idAsignado === null ? "Asignar" : "Reasignar"}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 14,
    gap: 10,
  },
  filaSuperior: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  textos: { flex: 1, gap: 4 },
  titulo: { fontSize: 15, fontWeight: "700", color: "#111827" },
  tituloCompletada: { color: "#6B7280", textDecorationLine: "line-through" },
  descripcion: { fontSize: 13, color: "#6B7280", lineHeight: 18 },
  insignia: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  insigniaPendiente: { backgroundColor: "#EEF2FF" },
  insigniaCompletada: { backgroundColor: "#ECFDF5" },
  insigniaTexto: { fontSize: 12, fontWeight: "600" },
  insigniaTextoPendiente: { color: "#4F46E5" },
  insigniaTextoCompletada: { color: "#059669" },
  filaAsignado: { flexDirection: "row", alignItems: "center", gap: 8 },
  asignado: { flex: 1, fontSize: 13, color: "#374151" },
  sinAsignar: { fontSize: 13, color: "#9CA3AF", fontStyle: "italic" },
  error: { fontSize: 12, color: "#B91C1C", backgroundColor: "#FEF2F2", borderRadius: 8, padding: 8 },
  acciones: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  botonPrincipal: { backgroundColor: "#4F46E5", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  botonPrincipalTexto: { color: "#fff", fontSize: 13, fontWeight: "700" },
  botonSecundario: { backgroundColor: "#EEF2FF", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  botonSecundarioTexto: { color: "#4F46E5", fontSize: 13, fontWeight: "700" },
  botonDeshabilitado: { opacity: 0.55 },
});
