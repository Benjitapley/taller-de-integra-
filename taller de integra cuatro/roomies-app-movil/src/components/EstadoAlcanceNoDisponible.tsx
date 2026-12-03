import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { CustomButton } from "@/components/CustomButton";

export function EstadoAlcanceNoDisponible({ titulo, mensaje }: { titulo: string; mensaje: string }) {
  const router = useRouter();
  return (
    <View style={styles.contenedor}>
      <Text style={styles.titulo}>{titulo}</Text>
      <Text style={styles.mensaje}>{mensaje}</Text>
      <CustomButton
        titulo="Volver al inicio"
        onPress={() => router.replace("/(tabs)")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14, padding: 24, backgroundColor: "#F9FAFB" },
  titulo: { fontSize: 20, fontWeight: "700", color: "#111827", textAlign: "center" },
  mensaje: { fontSize: 15, lineHeight: 22, color: "#6B7280", textAlign: "center" },
});
