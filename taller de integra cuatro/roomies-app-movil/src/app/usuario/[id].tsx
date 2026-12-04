import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colors } from "@/theme/colors";
import { PerfilPublico as PerfilPorId } from "@/screens/Recorrido";
import { SolicitarConexion } from "@/screens/Personas";
import { CustomButton } from "@/components/CustomButton";

type ParametroPerfil = string | string[] | undefined;

function leerTexto(valor: ParametroPerfil): string {
  return (Array.isArray(valor) ? valor[0] : valor)?.trim() ?? "";
}

function leerNumero(valor: ParametroPerfil): number | null {
  const texto = leerTexto(valor);
  if (!/^\d+$/.test(texto)) return null;
  const numero = Number(texto);
  return Number.isSafeInteger(numero) ? numero : null;
}

function formatearCLP(valor: number): string {
  return new Intl.NumberFormat("es-CL", {
    style: "currency",
    currency: "CLP",
    maximumFractionDigits: 0,
  }).format(valor);
}

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte.charAt(0).toLocaleUpperCase("es-CL"))
    .join("");
}

export default function PerfilPublico() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    nombre?: string | string[];
    edad?: string | string[];
    presupuesto?: string | string[];
    ciudad?: string | string[];
    zonaInteres?: string | string[];
    ocupacion?: string | string[];
  }>();

  const id = leerNumero(params.id);
  const nombre = leerTexto(params.nombre);
  const edad = leerNumero(params.edad);
  const presupuesto = leerNumero(params.presupuesto);
  const ciudad = leerTexto(params.ciudad);
  const zonaInteres = leerTexto(params.zonaInteres);
  const ocupacion = leerTexto(params.ocupacion);
  const tienePerfil = id !== null && nombre.length > 0;
  if (id !== null && !nombre) return <PerfilPorId />;

  return (
    <ScrollView style={styles.pantalla} contentContainerStyle={styles.contenido}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Volver a la búsqueda"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.volver, pressed && styles.presionado]}
      >
        <Ionicons name="arrow-back" size={22} color={colors.primary} />
        <Text style={styles.textoVolver}>Volver</Text>
      </Pressable>

      {tienePerfil ? (
        <>
          <View style={styles.tarjetaPrincipal}>
            <View style={styles.avatar}>
              <Text style={styles.iniciales}>{iniciales(nombre)}</Text>
            </View>
            <Text style={styles.nombre}>{nombre}{edad !== null ? `, ${edad}` : ""}</Text>
            <Text style={styles.subtitulo}>Perfil público</Text>
          </View>

          <View style={styles.seccion}>
            <Text style={styles.tituloSeccion}>Información</Text>
            <Fila etiqueta="Ocupación" valor={ocupacion} />
            <Fila etiqueta="Ciudad" valor={ciudad} />
            <Fila etiqueta="Zona de interés" valor={zonaInteres} />
            <Fila etiqueta="Presupuesto mensual" valor={presupuesto === null ? "" : formatearCLP(presupuesto)} />
            <SolicitarConexion />
            <CustomButton titulo="Reportar persona" variante="contorno"
              onPress={() => router.push({pathname:"/reportes/crear",params:{idUsuario:String(id)}})} />
          </View>
        </>
      ) : (
        <View style={styles.estadoVacio}>
          <Ionicons name="person-circle-outline" size={54} color={colors.primary} />
          <Text style={styles.tituloVacio}>No pudimos abrir este perfil</Text>
          <Text style={styles.mensajeVacio}>
            Vuelve a Buscar, busca a la persona y abre su perfil desde el resultado.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <View style={styles.fila}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <Text style={styles.valor}>{valor || "No informado"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colors.background },
  contenido: { padding: 16, gap: 16 },
  volver: { minHeight: 44, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 8 },
  textoVolver: { color: colors.primary, fontSize: 15, fontWeight: "600" },
  presionado: { opacity: 0.7 },
  tarjetaPrincipal: { alignItems: "center", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 16, padding: 24, gap: 8 },
  avatar: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#EEF2FF", marginBottom: 8 },
  iniciales: { color: colors.primary, fontSize: 30, fontWeight: "800" },
  nombre: { color: "#111827", fontSize: 22, fontWeight: "800", textAlign: "center" },
  subtitulo: { color: "#6B7280", fontSize: 14 },
  seccion: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 16, padding: 18, gap: 16 },
  tituloSeccion: { color: "#111827", fontSize: 17, fontWeight: "700" },
  fila: { gap: 4 },
  etiqueta: { color: "#6B7280", fontSize: 12, fontWeight: "600" },
  valor: { color: "#111827", fontSize: 15 },
  estadoVacio: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  tituloVacio: { color: "#111827", fontSize: 18, fontWeight: "700", textAlign: "center" },
  mensajeVacio: { color: "#6B7280", fontSize: 14, lineHeight: 21, textAlign: "center" },
});
