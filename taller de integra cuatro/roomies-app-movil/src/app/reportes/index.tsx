import { Stack, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { CustomButton } from "@/components/CustomButton";
import { useAuth } from "@/hooks/useAuth";
import { consultarMisReportes, ESTADOS_REPORTE, type EstadoReporte, type Reporte, type TipoReporte } from "@/services/reportesService";

function etiqueta(valor: string) {
  if (valor === "En_Revision") return "En revisión";
  if (valor === "Publicacion") return "Publicación";
  return valor || "Todos";
}

function Filtros<T extends string>({ titulo, opciones, valor, seleccionar }: {
  titulo: string; opciones: readonly T[]; valor: T; seleccionar: (valor: T) => void;
}) {
  return <View style={styles.grupo}>
    <Text style={styles.categoria}>{titulo}</Text>
    <View style={styles.filtros}>{opciones.map(opcion => (
      <Pressable key={opcion} accessibilityRole="button" accessibilityLabel={titulo + ", " + etiqueta(opcion)}
        accessibilityState={{ selected: opcion === valor }} onPress={() => seleccionar(opcion)}
        style={[styles.opcion, opcion === valor && styles.activa]}>
        <Text style={{ color: opcion === valor ? "white" : "#4338CA" }}>{etiqueta(opcion)}</Text>
      </Pressable>
    ))}</View>
  </View>;
}

export default function MisReportes() {
  const { usuarioActual } = useAuth();
  const identidad = usuarioActual?.identidad.id;
  return identidad ? <Lista key={identidad} identidad={identidad} /> : null;
}

function Lista({ identidad }: { identidad: string }) {
  const [estado, setEstado] = useState<EstadoReporte | "">("");
  const [tipo, setTipo] = useState<TipoReporte | "">("");
  const [items, setItems] = useState<Reporte[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [consultado, setConsultado] = useState(false);
  const vigente = useRef(0);
  const ocupado = useRef(false);

  const cargar = useCallback(async (siguiente: string | null = null) => {
    if (ocupado.current) return;
    ocupado.current = true;
    const turno = vigente.current;
    setCargando(true);
    setError("");
    try {
      const resultado = await consultarMisReportes(identidad, estado, siguiente, tipo);
      if (vigente.current !== turno) return;
      if (!resultado.exito) {
        setError(resultado.estadoHttp === 503 ? "El servicio de reportes está temporalmente indisponible. Vuelve a intentarlo en unos momentos." : resultado.error);
        return;
      }
      setItems(actuales => Array.from(new Map(
        [...(siguiente ? actuales : []), ...resultado.datos.items].map(item => [item.id, item]),
      ).values()));
      // Un cursor repetido impediría progresar. Conserva las filas y explica el fallo.
      const nuevoCursor = resultado.datos.siguienteCursor;
      setCursor(nuevoCursor === siguiente ? null : nuevoCursor);
      if (nuevoCursor && nuevoCursor === siguiente) setError("No pudimos continuar la lista. Actualiza para volver a consultar.");
      setConsultado(true);
    } catch {
      if (vigente.current === turno) setError("No pudimos consultar tus reportes. Inténtalo nuevamente.");
    } finally {
      if (vigente.current === turno) { ocupado.current = false; setCargando(false); }
    }
  }, [identidad, estado, tipo]);

  useFocusEffect(useCallback(() => {
    vigente.current++;
    ocupado.current = false;
    setItems([]);
    setCursor(null);
    setConsultado(false);
    void cargar();
    return () => { vigente.current++; };
  }, [cargar]));

  return (
    <ScrollView contentContainerStyle={styles.contenido}>
      <Stack.Screen options={{ headerShown: true, title: "Mis reportes", headerTintColor: "#4F46E5" }} />
      <Filtros titulo="Estado" opciones={["", ...ESTADOS_REPORTE] as const} valor={estado} seleccionar={setEstado} />
      <Filtros titulo="Tipo de reporte" opciones={["", "Usuario", "Publicacion"] as const} valor={tipo} seleccionar={setTipo} />
      {items.map(item => (
        <View key={item.id} style={styles.reporte}>
          <Text style={styles.categoria}>{item.categoria}</Text>
          <Text>Reporte #{item.id} · {etiqueta(item.tipo)} · {etiqueta(item.estado)}</Text>
          <Text>{item.descripcion}</Text>
        </View>
      ))}
      {cargando ? <ActivityIndicator accessibilityLabel="Cargando reportes" color="#4F46E5" /> : null}
      {consultado && !error && !cargando && items.length === 0 ? <Text>{cursor
        ? "Aún no hay coincidencias en las páginas consultadas. Puedes cargar más."
        : "No tienes reportes para esta selección."}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {cursor ? <CustomButton titulo={error ? "Reintentar carga" : "Cargar más"} cargando={cargando} onPress={() => cargar(cursor)} /> : null}
      <CustomButton titulo="Actualizar" variante="contorno" deshabilitado={cargando} onPress={() => cargar()} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: 20, gap: 16, backgroundColor: "#F9FAFB", flexGrow: 1 },
  grupo: { gap: 6 },
  filtros: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  opcion: { minHeight: 44, paddingHorizontal: 14, justifyContent: "center", borderWidth: 1, borderColor: "#4338CA", borderRadius: 12, backgroundColor: "white" },
  activa: { backgroundColor: "#4338CA" },
  reporte: { padding: 16, gap: 8, backgroundColor: "white", borderRadius: 12, borderWidth: 1, borderColor: "#E5E7EB" },
  categoria: { fontSize: 16, fontWeight: "600", color: "#111827" },
  error: { color: "#B42318" },
});
