import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import BarraBusqueda from "@/components/BarraBusqueda";
import { CustomButton } from "@/components/CustomButton";
import EstadoVacio from "@/components/EstadoVacio";
import FiltrosPersonasModal from "@/components/FiltrosPersonasModal";
import { buscarPersonas, FILTROS_PERSONAS_VACIOS, type FiltrosBusquedaPersonas, type PersonaBuscada } from "@/services/busquedaPersonasService";
import { colors } from "@/theme/colors";

function PersonaCard({ persona }: { persona: PersonaBuscada }) {
  const ubicacion = persona.ciudad || persona.zonaInteres || "Ubicación no informada";
  return (
    <View style={styles.tarjeta}>
      <View style={styles.avatar}><Text style={styles.letra}>{persona.nombre.charAt(0).toLocaleUpperCase("es-CL")}</Text></View>
      <View style={styles.datos}>
        <Text style={styles.nombre} numberOfLines={1}>{persona.nombre}{persona.edad !== null ? `, ${persona.edad}` : ""}</Text>
        <Text style={styles.secundario} numberOfLines={1}>{persona.ocupacion || "Ocupación no informada"}</Text>
        <Text style={styles.secundario} numberOfLines={1}>{ubicacion}</Text>
        {persona.presupuesto !== null ? <Text style={styles.presupuesto}>Presupuesto: {formatearCLP(persona.presupuesto)}</Text> : null}
      </View>
    </View>
  );
}

function formatearCLP(valor: number) {
  return new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 }).format(valor);
}

export default function BuscadorPersonas() {
  const [busqueda, setBusqueda] = useState("");
  const [consulta, setConsulta] = useState("");
  const [filtros, setFiltros] = useState<FiltrosBusquedaPersonas>(FILTROS_PERSONAS_VACIOS);
  const [modalVisible, setModalVisible] = useState(false);
  const [personas, setPersonas] = useState<PersonaBuscada[]>([]);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);
  const [ultimaBusquedaFinalizada, setUltimaBusquedaFinalizada] = useState("");
  const hayFiltrosActivos = Boolean(
    filtros.edadMin || filtros.edadMax || filtros.presupuestoMax || filtros.zona ||
    filtros.ocupacion || filtros.nombreComuna,
  );
  const consultaEditada = busqueda.trim();
  const busquedaIniciada = Boolean(consultaEditada || hayFiltrosActivos);
  const hayCriteriosAplicados = Boolean(consulta || hayFiltrosActivos);
  const claveBusqueda = JSON.stringify([consulta, filtros, intento]);
  const cargando = busquedaIniciada && (
    consultaEditada !== consulta ||
    (hayCriteriosAplicados && ultimaBusquedaFinalizada !== claveBusqueda)
  );

  useEffect(() => {
    const temporizador = setTimeout(() => {
      const nuevaConsulta = busqueda.trim();
      if (nuevaConsulta !== consulta) {
        setPersonas([]);
        setConsulta(nuevaConsulta);
        setIntento((actual) => actual + 1);
      }
    }, 300);
    return () => clearTimeout(temporizador);
  }, [busqueda, consulta]);

  useEffect(() => {
    if (consultaEditada !== consulta || !hayCriteriosAplicados) return;

    let vigente = true;
    void buscarPersonas({ ...filtros, consulta })
      .then((resultado) => {
        if (!vigente) return;
        if (!resultado.exito) {
          setError(resultado.error);
          return;
        }
        setPersonas(resultado.personas);
      })
      .catch(() => { if (vigente) setError("No pudimos cargar las personas. Inténtalo otra vez."); })
      .finally(() => { if (vigente) setUltimaBusquedaFinalizada(claveBusqueda); });
    return () => { vigente = false; };
  }, [consulta, consultaEditada, hayCriteriosAplicados, filtros, intento, claveBusqueda]);

  function cambiarBusqueda(texto: string) {
    setBusqueda(texto);
    if (texto.trim() !== consulta) {
      setPersonas([]);
      setError("");
    }
  }

  function aplicarFiltros(nuevos: FiltrosBusquedaPersonas) {
    const cambiaron = (Object.keys(nuevos) as (keyof FiltrosBusquedaPersonas)[])
      .some((clave) => nuevos[clave] !== filtros[clave]);
    if (cambiaron) {
      setFiltros(nuevos);
      setPersonas([]);
      setError("");
    }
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
          <CustomButton titulo="Reintentar" onPress={() => setIntento((actual) => actual + 1)} />
        </View>
      ) : (
        <FlatList
          data={personas}
          keyExtractor={(persona) => String(persona.idUsuario)}
          renderItem={({ item }) => <PersonaCard persona={item} />}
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
