import { Ionicons } from "@expo/vector-icons";
import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SelectorDesplegable } from "@/components/publicaciones/SelectorDesplegable";
import { OPCIONES_TIPO_VIVIENDA } from "@/constants/tipoVivienda";
import { useUbicacionPublicacion } from "@/hooks/useUbicacionPublicacion";
import type { TipoVivienda } from "@/types/Publicacion";

export type FiltrosSeleccionados = {
  precioMinimo: string;
  precioMaximo: string;
  cuposDisponibles: string;
  idRegion: string;
  idComuna: string;
  nombreRegion: string;
  nombreComuna: string;
  tipoVivienda: TipoVivienda | "";
  mascota: "" | "si" | "no";
};

export const FILTROS_VACIOS: FiltrosSeleccionados = {
  precioMinimo: "",
  precioMaximo: "",
  cuposDisponibles: "",
  idRegion: "",
  idComuna: "",
  nombreRegion: "",
  nombreComuna: "",
  tipoVivienda: "",
  mascota: "",
};

type Props = {
  visible: boolean;
  valores: FiltrosSeleccionados;
  onCerrar: () => void;
  onAplicar: (filtros: FiltrosSeleccionados) => void;
};

function SoloDigitos({ value, onChangeText, placeholder }: { value: string; onChangeText: (value: string) => void; placeholder: string }) {
  return (
    <TextInput
      value={value}
      onChangeText={(texto) => onChangeText(texto.replace(/\D/g, ""))}
      placeholder={placeholder}
      placeholderTextColor="#9CA3AF"
      keyboardType="number-pad"
      style={styles.input}
    />
  );
}

export default function FiltrosModal({ visible, valores, onCerrar, onAplicar }: Props) {
  const [filtros, setFiltros] = useState(valores);
  const [errorRango, setErrorRango] = useState("");

  const fijarUbicacion = useCallback((cambios: Partial<Pick<
    FiltrosSeleccionados,
    "idRegion" | "nombreRegion" | "idComuna" | "nombreComuna"
  >>) => {
    setFiltros((actuales) => ({
      ...actuales,
      ...cambios,
      ...(cambios.idRegion !== undefined ? { idComuna: "", nombreComuna: "" } : {}),
    }));
  }, []);

  const ubicacion = useUbicacionPublicacion({
    idRegion: filtros.idRegion,
    idComuna: filtros.idComuna,
    activo: visible,
    onFijar: fijarUbicacion,
  });

  const aplicar = () => {
    const minimo = filtros.precioMinimo ? Number(filtros.precioMinimo) : undefined;
    const maximo = filtros.precioMaximo ? Number(filtros.precioMaximo) : undefined;
    const cupos = filtros.cuposDisponibles ? Number(filtros.cuposDisponibles) : undefined;
    if ((minimo !== undefined && (!Number.isSafeInteger(minimo) || minimo > 10_000_000)) ||
        (maximo !== undefined && (!Number.isSafeInteger(maximo) || maximo > 10_000_000)) ||
        (cupos !== undefined && (!Number.isSafeInteger(cupos) || cupos < 1 || cupos > 2_147_483_647)) ||
        (minimo !== undefined && maximo !== undefined && minimo > maximo)) {
      setErrorRango("Revisa los precios (hasta $10.000.000) y los cupos (desde 1). El mínimo no puede superar el máximo.");
      return;
    }
    onAplicar(filtros);
  };

  const limpiar = () => {
    setFiltros(FILTROS_VACIOS);
    setErrorRango("");
    onAplicar(FILTROS_VACIOS);
    onCerrar();
  };

  const comunas = [
    { id: 0, nombre: "Todas las comunas" },
    ...ubicacion.comunas.map((comuna) => ({ id: comuna.idComuna, nombre: comuna.nombre })),
  ];

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCerrar}>
      <View style={styles.fondo}>
        <View style={styles.hoja}>
          <View style={styles.filaTitulo}>
            <Text style={styles.titulo}>Filtros de arriendos</Text>
            <Pressable onPress={onCerrar} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cerrar filtros">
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

            <Text style={styles.etiqueta}>Precio mínimo (CLP)</Text>
            <SoloDigitos value={filtros.precioMinimo} onChangeText={(precioMinimo) => setFiltros({ ...filtros, precioMinimo })} placeholder="Sin mínimo" />
            <Text style={styles.etiqueta}>Precio máximo (CLP)</Text>
            <SoloDigitos value={filtros.precioMaximo} onChangeText={(precioMaximo) => setFiltros({ ...filtros, precioMaximo })} placeholder="Sin máximo" />
            <Text style={styles.etiqueta}>Cupos disponibles exactos</Text>
            <SoloDigitos value={filtros.cuposDisponibles} onChangeText={(cuposDisponibles) => setFiltros({ ...filtros, cuposDisponibles })} placeholder="Cualquier cantidad" />

            <Text style={styles.etiqueta}>Tipo de vivienda</Text>
            <View style={styles.chips}>
              <Pressable onPress={() => setFiltros({ ...filtros, tipoVivienda: "" })} style={[styles.chip, !filtros.tipoVivienda && styles.chipActivo]}>
                <Text style={[styles.chipTexto, !filtros.tipoVivienda && styles.chipTextoActivo]}>Todos</Text>
              </Pressable>
              {OPCIONES_TIPO_VIVIENDA.map((opcion) => {
                const activa = filtros.tipoVivienda === opcion.valor;
                return <Pressable key={opcion.valor} onPress={() => setFiltros({ ...filtros, tipoVivienda: opcion.valor })} style={[styles.chip, activa && styles.chipActivo]}>
                  <Text style={[styles.chipTexto, activa && styles.chipTextoActivo]}>{opcion.etiqueta}</Text>
                </Pressable>;
              })}
            </View>

            <Text style={styles.etiqueta}>Mascotas</Text>
            <View style={styles.chips}>
              {([ ["", "Indiferente"], ["si", "Acepta"], ["no", "No acepta"] ] as const).map(([valor, etiqueta]) => {
                const activa = filtros.mascota === valor;
                return <Pressable key={etiqueta} onPress={() => setFiltros({ ...filtros, mascota: valor })} style={[styles.chip, activa && styles.chipActivo]}>
                  <Text style={[styles.chipTexto, activa && styles.chipTextoActivo]}>{etiqueta}</Text>
                </Pressable>;
              })}
            </View>
            {errorRango ? <Text accessibilityRole="alert" style={styles.error}>{errorRango}</Text> : null}
          </ScrollView>

          <View style={styles.filaBotones}>
            <Pressable style={styles.botonSecundario} onPress={limpiar}>
              <Text style={styles.textoSecundario}>Limpiar</Text>
            </Pressable>
            <Pressable style={styles.botonPrincipal} onPress={aplicar}>
              <Text style={styles.textoPrincipal}>Aplicar filtros</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(17, 24, 39, 0.4)" },
  hoja: { maxHeight: "88%", backgroundColor: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 10 },
  filaTitulo: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  titulo: { fontSize: 18, fontWeight: "800", color: "#111827" },
  etiqueta: { fontSize: 13, fontWeight: "700", color: "#111827", marginTop: 6, marginBottom: 6 },
  input: { minHeight: 48, borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: "#111827", backgroundColor: "#fff", marginBottom: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  chip: { borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 },
  chipActivo: { backgroundColor: "#4F46E5", borderColor: "#4F46E5" },
  chipTexto: { color: "#374151", fontSize: 13 },
  chipTextoActivo: { color: "#fff", fontWeight: "700" },
  error: { color: "#B42318", fontSize: 12, marginVertical: 8 },
  filaBotones: { flexDirection: "row", gap: 10, paddingTop: 8 },
  botonSecundario: { flex: 1, borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  textoSecundario: { color: "#374151", fontWeight: "700" },
  botonPrincipal: { flex: 1, backgroundColor: "#4F46E5", borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  textoPrincipal: { color: "#fff", fontWeight: "700" },
});
