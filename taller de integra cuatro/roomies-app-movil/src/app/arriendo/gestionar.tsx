import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { CustomButton } from "@/components/CustomButton";
import { consultarPropiedadPublicacion, obtenerCuposPublicacion } from "@/services/publicacionesService";
import { obtenerGestionArriendo, obtenerIdArriendoDePublicacion, retirarIntegranteArriendo, type GestionArriendo, type PersonaArriendo } from "@/services/arriendosService";

export default function GestionarArriendo() {
  const params = useLocalSearchParams<{ publicacionId?: string }>();
  const router = useRouter();
  const idPublicacion = Number(params.publicacionId);
  const [gestion, setGestion] = useState<GestionArriendo | null>(null);
  const [cupos, setCupos] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [objetivo, setObjetivo] = useState<PersonaArriendo | null>(null);
  const [motivo, setMotivo] = useState("");
  const [retirando, setRetirando] = useState(false);
  const retirandoRef = useRef(false);
  const activoRef = useRef(true);

  const cargar = useCallback(async (): Promise<boolean> => {
    if (!Number.isSafeInteger(idPublicacion) || idPublicacion < 1) {
      setError("No pudimos identificar la publicación.");
      setCargando(false);
      return false;
    }
    setCargando(true);
    setError(null);
    const propiedad = await consultarPropiedadPublicacion(idPublicacion);
    if (!activoRef.current) return false;
    if (!propiedad.exito || !propiedad.esPropietario) {
      setError(propiedad.exito ? "Solo el propietario del aviso puede gestionar sus integrantes." : propiedad.error);
      setCargando(false);
      return false;
    }
    const relacion = await obtenerIdArriendoDePublicacion(idPublicacion);
    if (!activoRef.current) return false;
    if (!relacion.exito) {
      setError(relacion.error);
      setCargando(false);
      return false;
    }
    if (relacion.idArriendo === null) {
      setError("Este aviso aún no tiene un arriendo asociado. Debe existir una postulación aceptada.");
      setCargando(false);
      return false;
    }
    const resultado = await obtenerGestionArriendo(relacion.idArriendo, idPublicacion);
    if (!activoRef.current) return false;
    if (!resultado.exito) {
      setError(resultado.error);
      setCargando(false);
      return false;
    }
    setGestion(resultado.datos);
    try {
      const disponibilidad = await obtenerCuposPublicacion(idPublicacion);
      if (activoRef.current) setCupos(`${disponibilidad.cuposDisponibles} de ${disponibilidad.cuposTotales} disponibles`);
    } catch {
      if (activoRef.current) setCupos(null);
    }
    if (activoRef.current) setCargando(false);
    return true;
  }, [idPublicacion]);

  useEffect(() => {
    activoRef.current = true;
    const temporizador = setTimeout(() => { void cargar(); }, 0);
    return () => { activoRef.current = false; clearTimeout(temporizador); };
  }, [cargar]);

  const confirmarRetiro = async () => {
    if (!objetivo || retirandoRef.current || !gestion) return;
    if (motivo.trim().length < 1 || motivo.trim().length > 500) {
      Alert.alert("Revisa el motivo", "Escribe un motivo de entre 1 y 500 caracteres.");
      return;
    }
    retirandoRef.current = true;
    setRetirando(true);
    const resultado = await retirarIntegranteArriendo(gestion.idArriendo, objetivo.id, motivo);
    if (!resultado.exito) {
      retirandoRef.current = false;
      setRetirando(false);
      Alert.alert("No se pudo retirar al integrante", resultado.error);
      return;
    }
    const nombre = objetivo.nombre;
    setObjetivo(null);
    setMotivo("");
    const refrescoCorrecto = await cargar();
    retirandoRef.current = false;
    setRetirando(false);
    Alert.alert(
      "Retiro confirmado",
      refrescoCorrecto
        ? `${nombre} fue retirado del arriendo y se actualizó la información.`
        : `${nombre} fue retirado por el servicio, pero no pudimos recargar la lista. Pulsa Reintentar para actualizarla.`,
    );
  };

  const renderPersonas = (titulo: string, personas: PersonaArriendo[], permitirRetiro: boolean) => (
    <View style={styles.seccion}>
      <Text style={styles.subtitulo}>{titulo} ({personas.length})</Text>
      {personas.length === 0 ? <Text style={styles.secundario}>No hay personas en esta sección.</Text> : personas.map((persona) => (
        <View key={`${titulo}-${persona.id}`} style={styles.persona}>
          <View style={styles.datosPersona}>
            <Text style={styles.nombre}>{persona.nombre}</Text>
            {persona.estado ? <Text style={styles.secundario}>Estado: {persona.estado}</Text> : null}
          </View>
          {permitirRetiro ? (
            <Pressable disabled={!gestion?.puedeRetirar} onPress={() => { setObjetivo(persona); setMotivo(""); }} accessibilityRole="button" accessibilityLabel={`Retirar a ${persona.nombre}`}>
              <Text style={[styles.accion, !gestion?.puedeRetirar && styles.accionDeshabilitada]}>Retirar</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );

  return (
    <View style={styles.pantalla}>
      <Stack.Screen options={{ title: "Integrantes del arriendo", headerShown: true }} />
      {cargando ? <ActivityIndicator style={styles.cargando} size="large" /> : error ? (
        <View style={styles.errorContenedor}>
          <Text style={styles.errorTitulo}>No pudimos cargar la gestión del arriendo</Text>
          <Text style={styles.secundario}>{error}</Text>
          <CustomButton titulo="Reintentar" onPress={() => void cargar()} />
        </View>
      ) : gestion ? (
        <ScrollView contentContainerStyle={styles.contenido}>
          <Text style={styles.titulo}>Gestión de integrantes</Text>
          <Text style={styles.secundario}>Los postulantes y quienes ya integran el arriendo se muestran por separado. El contrato permite retirar al último integrante y finalizar el arriendo.</Text>
          <View style={styles.cupos}><Text style={styles.cuposTexto}>{cupos ?? "Cupos no disponibles"}</Text></View>
          {renderPersonas("Integrantes activos", gestion.integrantes, true)}
          {renderPersonas("Postulantes", gestion.postulantes, false)}
          <CustomButton titulo="Volver a la publicación" variante="contorno" onPress={() => router.back()} />
        </ScrollView>
      ) : null}

      <Modal visible={objetivo !== null} transparent animationType="fade" onRequestClose={() => { if (!retirando) setObjetivo(null); }}>
        <View style={styles.fondoModal}>
          <View style={styles.modal}>
            <Text style={styles.titulo}>Retirar integrante</Text>
            <Text style={styles.secundario}>Vas a retirar a {objetivo?.nombre}. Indica el motivo (máximo 500 caracteres).</Text>
            <TextInput value={motivo} onChangeText={setMotivo} editable={!retirando} multiline maxLength={500} placeholder="Motivo del retiro" style={styles.input} accessibilityLabel="Motivo del retiro" />
            <Text style={styles.contador}>{motivo.trim().length}/500</Text>
            <CustomButton titulo="Confirmar retiro" onPress={() => Alert.alert("¿Confirmas el retiro?", "La persona perderá su acceso al arriendo.", [{ text: "Cancelar", style: "cancel" }, { text: "Confirmar", style: "destructive", onPress: () => void confirmarRetiro() }])} cargando={retirando} deshabilitado={motivo.trim().length < 1 || retirando} />
            <CustomButton titulo="Cancelar" variante="contorno" onPress={() => { setObjetivo(null); setMotivo(""); }} deshabilitado={retirando} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: "#F9FAFB" },
  contenido: { padding: 20, gap: 16 },
  cargando: { flex: 1 },
  errorContenedor: { flex: 1, justifyContent: "center", padding: 24, gap: 14 },
  titulo: { color: "#111827", fontSize: 22, fontWeight: "700" },
  subtitulo: { color: "#111827", fontSize: 17, fontWeight: "700", marginBottom: 8 },
  secundario: { color: "#6B7280", fontSize: 14, lineHeight: 20 },
  cupos: { padding: 14, backgroundColor: "#EEF2FF", borderRadius: 10 },
  cuposTexto: { color: "#4338CA", fontWeight: "700" },
  seccion: { backgroundColor: "#fff", borderRadius: 12, borderColor: "#E5E7EB", borderWidth: 1, padding: 16, gap: 10 },
  persona: { flexDirection: "row", alignItems: "center", borderTopColor: "#E5E7EB", borderTopWidth: 1, paddingTop: 12 },
  datosPersona: { flex: 1, gap: 3 },
  nombre: { color: "#111827", fontSize: 15, fontWeight: "600" },
  accion: { color: "#B91C1C", fontWeight: "700", padding: 8 },
  accionDeshabilitada: { color: "#9CA3AF" },
  fondoModal: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(0,0,0,0.45)" },
  modal: { backgroundColor: "#fff", borderRadius: 16, padding: 20, gap: 12 },
  input: { minHeight: 100, textAlignVertical: "top", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 10, padding: 12, color: "#111827" },
  contador: { textAlign: "right", color: "#6B7280", fontSize: 12 },
  errorTitulo: { color: "#111827", fontSize: 18, fontWeight: "700" },
});
