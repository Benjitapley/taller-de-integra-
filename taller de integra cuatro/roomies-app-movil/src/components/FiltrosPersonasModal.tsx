import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SelectorDesplegable } from "@/components/publicaciones/SelectorDesplegable";
import { useUbicacionPublicacion } from "@/hooks/useUbicacionPublicacion";
import { FILTROS_PERSONAS_VACIOS, type FiltrosBusquedaPersonas } from "@/services/busquedaPersonasService";

interface Props {
  visible: boolean;
  onClose: () => void;
  filtrosActuales: FiltrosBusquedaPersonas;
  onAplicar: (filtros: FiltrosBusquedaPersonas) => void;
}

export default function FiltrosPersonasModal({ visible, onClose, filtrosActuales, onAplicar }: Props) {
  const [filtros, setFiltros] = useState(filtrosActuales);
  const [errorRango, setErrorRango] = useState("");

  const fijarUbicacion = useCallback((cambios: Partial<Pick<
    FiltrosBusquedaPersonas,
    "idRegion" | "nombreRegion" | "idComuna" | "nombreComuna"
  >>) => setFiltros((actuales) => ({
    ...actuales,
    ...cambios,
    ...(cambios.idRegion !== undefined ? { idComuna: "", nombreComuna: "" } : {}),
  })), []);

  const ubicacion = useUbicacionPublicacion({
    idRegion: filtros.idRegion,
    idComuna: filtros.idComuna,
    activo: visible,
    onFijar: fijarUbicacion,
  });

  const comunas = [
    { id: 0, nombre: "Todas las comunas" },
    ...ubicacion.comunas.map((comuna) => ({ id: comuna.idComuna, nombre: comuna.nombre })),
  ];

  function aplicar() {
    const minimo = filtros.edadMin ? Number(filtros.edadMin) : undefined;
    const maximo = filtros.edadMax ? Number(filtros.edadMax) : undefined;
    const presupuesto = filtros.presupuestoMax ? Number(filtros.presupuestoMax) : undefined;
    if ((minimo !== undefined && (!Number.isInteger(minimo) || minimo < 18 || minimo > 120)) ||
        (maximo !== undefined && (!Number.isInteger(maximo) || maximo < 18 || maximo > 120)) ||
        (presupuesto !== undefined && (!Number.isSafeInteger(presupuesto) || presupuesto < 0)) ||
        (minimo !== undefined && maximo !== undefined && minimo > maximo)) {
      setErrorRango("Revisa las edades (18–120) y el presupuesto máximo.");
      return;
    }
    onAplicar(filtros);
    onClose();
  }

  function limpiar() {
    setFiltros(FILTROS_PERSONAS_VACIOS);
    setErrorRango("");
    onAplicar(FILTROS_PERSONAS_VACIOS);
    onClose();
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.hoja}>
          <View style={styles.filaTitulo}>
            <Text style={styles.titulo}>Filtros de personas</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cerrar filtros">
              <Ionicons name="close" size={22} color="#6B7280" />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <SelectorDesplegable
              etiqueta="Región"
              icono="map-outline"
              placeholder="La Araucanía"
              opciones={ubicacion.regiones.map((region) => ({ id: region.idRegion, nombre: region.nombre }))}
              valor={filtros.idRegion}
              onCambiar={(opcion) => ubicacion.elegirRegion(opcion.id, opcion.nombre)}
              cargando={ubicacion.cargandoRegiones}
              error={ubicacion.errorRegiones}
              onReintentar={ubicacion.errorRegiones ? ubicacion.reintentarRegiones : undefined}
            />
            <SelectorDesplegable
              etiqueta="Comuna"
              icono="location-outline"
              placeholder="Todas las comunas"
              opciones={comunas}
              valor={filtros.idComuna || "0"}
              onCambiar={(opcion) => opcion.id === 0
                ? fijarUbicacion({ idComuna: "", nombreComuna: "" })
                : ubicacion.elegirComuna(opcion.id, opcion.nombre)}
              cargando={ubicacion.cargandoComunas}
              error={ubicacion.errorComunas}
              onReintentar={ubicacion.errorComunas ? ubicacion.reintentarComunas : undefined}
              deshabilitado={!filtros.idRegion}
            />

            <Text style={styles.etiqueta}>Edad mínima</Text>
            <TextInput style={styles.input} value={filtros.edadMin} keyboardType="number-pad" placeholder="18" placeholderTextColor="#9CA3AF"
              onChangeText={(edadMin) => setFiltros({ ...filtros, edadMin: edadMin.replace(/\D/g, "") })} />
            <Text style={styles.etiqueta}>Edad máxima</Text>
            <TextInput style={styles.input} value={filtros.edadMax} keyboardType="number-pad" placeholder="120" placeholderTextColor="#9CA3AF"
              onChangeText={(edadMax) => setFiltros({ ...filtros, edadMax: edadMax.replace(/\D/g, "") })} />
            <Text style={styles.etiqueta}>Presupuesto máximo (CLP)</Text>
            <TextInput style={styles.input} value={filtros.presupuestoMax} keyboardType="number-pad" placeholder="Sin máximo" placeholderTextColor="#9CA3AF"
              onChangeText={(presupuestoMax) => setFiltros({ ...filtros, presupuestoMax: presupuestoMax.replace(/\D/g, "") })} />
            <Text style={styles.etiqueta}>Zona de interés</Text>
            <TextInput style={styles.input} value={filtros.zona} maxLength={250} placeholder="Ej. Centro" placeholderTextColor="#9CA3AF"
              onChangeText={(zona) => setFiltros({ ...filtros, zona })} />
            <Text style={styles.etiqueta}>Ocupación</Text>
            <View style={styles.chips}>
              {([ ["", "Todas"], ["Estudiante", "Estudiante"], ["Trabajador", "Trabajador"], ["Ambos", "Ambos"] ] as const).map(([valor, etiqueta]) => {
                const activa = filtros.ocupacion === valor;
                return <Pressable key={etiqueta} onPress={() => setFiltros({ ...filtros, ocupacion: valor })} style={[styles.chip, activa && styles.chipActivo]}>
                  <Text style={[styles.chipTexto, activa && styles.chipTextoActivo]}>{etiqueta}</Text>
                </Pressable>;
              })}
            </View>
            {errorRango ? <Text accessibilityRole="alert" style={styles.error}>{errorRango}</Text> : null}
          </ScrollView>
          <View style={styles.botones}>
            <Pressable onPress={limpiar} style={styles.limpiar}><Text style={styles.textoLimpiar}>Limpiar</Text></Pressable>
            <Pressable onPress={aplicar} style={styles.aplicar}><Text style={styles.textoAplicar}>Aplicar filtros</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  hoja: { maxHeight: "88%", backgroundColor: "white", padding: 20, borderTopLeftRadius: 22, borderTopRightRadius: 22, gap: 8 },
  filaTitulo: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  titulo: { fontSize: 18, fontWeight: "800", color: "#111827" },
  etiqueta: { fontSize: 13, fontWeight: "700", marginTop: 5, marginBottom: 5, color: "#111827" },
  input: { minHeight: 46, borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 10, paddingHorizontal: 12, color: "#111827", marginBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginVertical: 4 },
  chip: { borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  chipActivo: { backgroundColor: "#4F46E5", borderColor: "#4F46E5" },
  chipTexto: { color: "#374151", fontSize: 13 },
  chipTextoActivo: { color: "#fff", fontWeight: "700" },
  error: { color: "#B42318", marginVertical: 8, fontSize: 12 },
  botones: { flexDirection: "row", gap: 10, paddingTop: 8 },
  limpiar: { flex: 1, paddingVertical: 13, borderRadius: 12, borderWidth: 1, borderColor: "#E5E7EB", alignItems: "center" },
  textoLimpiar: { color: "#374151", fontWeight: "700" },
  aplicar: { flex: 1, paddingVertical: 13, borderRadius: 12, backgroundColor: "#4F46E5", alignItems: "center" },
  textoAplicar: { color: "#fff", fontWeight: "700" },
});
