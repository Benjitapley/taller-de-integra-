import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import BarraBusqueda from "@/components/BarraBusqueda";
import { CustomButton } from "@/components/CustomButton";
import EstadoVacio from "@/components/EstadoVacio";
import FiltrosPersonasModal from "@/components/FiltrosPersonasModal";
import { buscarPersonas, FILTROS_PERSONAS_VACIOS, type FiltrosBusquedaPersonas, type PersonaBuscada } from "@/services/busquedaPersonasService";
import { colors } from "@/theme/colors";

function PersonaCard({ persona, onPress }: { persona: PersonaBuscada; onPress: () => void }) {
  const ubicacion = persona.ciudad || persona.zonaInteres || "Ubicación no informada";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir perfil de ${persona.nombre}`}
      onPress={onPress}
      style={({ pressed }) => [styles.tarjeta, pressed && styles.tarjetaPresionada]}
    >
      <View style={styles.avatar}><Text style={styles.letra}>{persona.nombre.charAt(0).toLocaleUpperCase("es-CL")}</Text></View>
      <View style={styles.datos}>
        <Text style={styles.nombre} numberOfLines={1}>{persona.nombre}{persona.edad !== null ? `, ${persona.edad}` : ""}</Text>
        <Text style={styles.secundario} numberOfLines={1}>{persona.ocupacion || "Ocupación no informada"}</Text>
        <Text style={styles.secundario} numberOfLines={1}>{ubicacion}</Text>
        {persona.presupuesto !== null ? <Text style={styles.presupuesto}>Presupuesto: {formatearCLP(persona.presupuesto)}</Text> : null}
      </View>
    </Pressable>
  );
}

function formatearCLP(valor: number) {
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(valor);
}

export default function BuscadorPersonas() {
  const router = useRouter();
  const [busqueda, setBusqueda] = useState("");
  const [filtros, setFiltros] = useState<FiltrosBusquedaPersonas>(FILTROS_PERSONAS_VACIOS);
  const [modalVisible, setModalVisible] = useState(false);
  const [personas, setPersonas] = useState<PersonaBuscada[]>([]);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [solicitud, setSolicitud] = useState<{
    consulta: string;
    filtros: FiltrosBusquedaPersonas;
  } | null>(null);
  const busquedaIniciada = solicitud !== null;
  const hayFiltrosActivos = Boolean(
    filtros.edadMin.trim() || filtros.edadMax.trim() || filtros.presupuestoMax.trim() ||
    filtros.zona.trim() || filtros.ocupacion || filtros.idRegion || filtros.idComuna ||
    filtros.nombreRegion || filtros.nombreComuna,
  );

  useEffect(() => {
    if (!solicitud) return;

    let vigente = true;
    void buscarPersonas({ ...solicitud.filtros, consulta: solicitud.consulta })
      .then((resultado) => {
        if (!vigente) return;
        if (!resultado.exito) {
          setError(resultado.error);
          return;
        }
        setPersonas(resultado.personas);
      })
      .catch(() => { if (vigente) setError("No pudimos cargar las personas. Inténtalo otra vez."); })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [solicitud, intento]);

  function cambiarBusqueda(texto: string) {
    setBusqueda(texto);
  }

  function ejecutarBusqueda() {
    if (!busqueda.trim() && !hayFiltrosActivos) return;

    setPersonas([]);
    setError("");
    setCargando(true);
    setSolicitud({ consulta: busqueda.trim(), filtros: { ...filtros } });
    setIntento((actual) => actual + 1);
  }

  function reintentarBusqueda() {
    setError("");
    setCargando(true);
    setIntento((actual) => actual + 1);
  }

  function aplicarFiltros(nuevos: FiltrosBusquedaPersonas) {
    setFiltros(nuevos);
    setModalVisible(false);
  }

  return (
    <View style={styles.contenedor}>
      <BarraBusqueda
        valor={busqueda}
        onCambiarValor={cambiarBusqueda}
        onPresionarFiltros={() => setModalVisible(true)}
        placeholder="Nombre, comuna o palabra clave..."
      />
      <CustomButton titulo="Buscar" onPress={ejecutarBusqueda} cargando={cargando} />
      {busquedaIniciada && (
        <View style={styles.resumen}>
          <Text style={styles.resumenTexto}>{cargando ? "Buscando personas…" : `${personas.length} ${personas.length === 1 ? "persona encontrada" : "personas encontradas"}`}</Text>
        </View>
      )}
      <View style={styles.encabezado}>
        <Text style={styles.titulo}>Encuentra roomies</Text>
        {busquedaIniciada && !cargando && !error ? <Text style={styles.cantidad}>{personas.length}</Text> : null}
      </View>

      {modalVisible ? <FiltrosPersonasModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        filtrosActuales={filtros}
        onAplicar={aplicarFiltros}
      /> : null}

      {cargando && personas.length === 0 ? (
        <View style={styles.estado}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : error ? (
        <View style={styles.estado}>
          <Text style={styles.error}>{error}</Text>
          <CustomButton titulo="Reintentar" onPress={reintentarBusqueda} />
        </View>
      ) : (
        <FlatList
          data={personas}
          keyExtractor={(persona) => String(persona.idUsuario)}
          renderItem={({ item }) => (
            <PersonaCard
              persona={item}
              onPress={() => router.push({
                pathname: "/usuario/[id]",
                params: {
                  id: String(item.idUsuario),
                  nombre: item.nombre,
                  edad: item.edad === null ? "" : String(item.edad),
                  presupuesto: item.presupuesto === null ? "" : String(item.presupuesto),
                  ciudad: item.ciudad ?? "",
                  zonaInteres: item.zonaInteres ?? "",
                  ocupacion: item.ocupacion ?? "",
                },
              })}
            />
          )}
          contentContainerStyle={personas.length ? styles.lista : styles.listaVacia}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            busquedaIniciada ? (
              <EstadoVacio
                titulo="No encontramos personas"
                mensaje="Prueba con otro nombre, comuna, rango de edad u ocupación."
                icono="people-outline"
              />
            ) : (
              <EstadoVacio
                titulo="¿A quién buscas?"
                mensaje="Escribe un nombre o palabra clave, o aplica filtros. Aquí aparecerán los perfiles coincidentes."
                icono="search-outline"
              />
            )
          }
          ListFooterComponent={cargando ? <ActivityIndicator style={styles.cargandoMas} color={colors.primary} /> : null}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, padding: 16, gap: 12, backgroundColor: colors.background },
  resumen: { backgroundColor: "#EEF2FF", borderRadius: 10, padding: 10 },
  resumenTexto: { fontSize: 12, color: colors.primary },
  encabezado: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
  titulo: { fontSize: 16, fontWeight: "700", color: "#111827" },
  cantidad: { minWidth: 24, textAlign: "center", backgroundColor: "#EEF2FF", color: colors.primary, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: "700" },
  lista: { gap: 12, paddingBottom: 18 },
  listaVacia: { flexGrow: 1, paddingBottom: 18 },
  tarjeta: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 14, padding: 14 },
  tarjetaPresionada: { opacity: 0.75 },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: "#EEF2FF" },
  letra: { color: colors.primary, fontSize: 22, fontWeight: "800" },
  datos: { flex: 1, gap: 3 },
  nombre: { fontSize: 15, fontWeight: "700", color: "#111827" },
  secundario: { fontSize: 12, color: "#6B7280" },
  presupuesto: { fontSize: 12, fontWeight: "700", color: colors.primary, marginTop: 3 },
  estado: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  error: { color: "#B42318", textAlign: "center" },
  cargandoMas: { paddingVertical: 12 },
});
