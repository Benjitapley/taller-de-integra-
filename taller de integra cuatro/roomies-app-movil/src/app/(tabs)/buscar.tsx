import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import BuscadorPersonas from "@/components/BuscadorPersonas";
import CatalogoPublicaciones from "@/components/publicaciones/CatalogoPublicaciones";
import { colors } from "@/theme/colors";

export default function Buscar() {
  const [tipoBusqueda, setTipoBusqueda] = useState<"arriendos" | "personas">("arriendos");

  return (
    <View style={styles.pantalla}>
      <View style={styles.encabezado}>
        <Text style={styles.titulo}>¿Hay cupo?</Text>
        <Text style={styles.subtitulo}>Encuentra arriendos disponibles o personas para compartir.</Text>
        <View style={styles.selector} accessibilityRole="tablist">
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tipoBusqueda === "arriendos" }}
            onPress={() => setTipoBusqueda("arriendos")}
            style={[styles.opcion, tipoBusqueda === "arriendos" && styles.opcionActiva]}
          >
            <Text style={[styles.textoOpcion, tipoBusqueda === "arriendos" && styles.textoOpcionActivo]}>Arriendos</Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: tipoBusqueda === "personas" }}
            onPress={() => setTipoBusqueda("personas")}
            style={[styles.opcion, tipoBusqueda === "personas" && styles.opcionActiva]}
          >
            <Text style={[styles.textoOpcion, tipoBusqueda === "personas" && styles.textoOpcionActivo]}>Personas</Text>
          </Pressable>
        </View>
      </View>

      {tipoBusqueda === "arriendos" ? (
        <CatalogoPublicaciones requiereBusqueda />
      ) : (
        <View style={styles.contenedorPersonas}>
          <BuscadorPersonas />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colors.background },
  encabezado: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, gap: 6 },
  titulo: { color: colors.primary, fontSize: 24, fontWeight: "800" },
  subtitulo: { color: "#6B7280", fontSize: 14 },
  selector: {
    flexDirection: "row",
    backgroundColor: "#EEE9FF",
    borderRadius: 16,
    padding: 5,
    marginTop: 10,
  },
  opcion: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 46, borderRadius: 12 },
  opcionActiva: { backgroundColor: colors.primary },
  textoOpcion: { color: colors.primary, fontSize: 14, fontWeight: "700", textTransform: "uppercase" },
  textoOpcionActivo: { color: "#FFFFFF" },
  contenedorPersonas: { flex: 1 },
});
