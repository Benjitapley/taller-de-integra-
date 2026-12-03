import { Stack, router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, TextInput, StyleSheet } from "react-native";
import { CustomButton } from "@/components/CustomButton";
import { useAuth } from "@/hooks/useAuth";
import { CATEGORIAS_REPORTE, enviarReporte, prepararReporte, type CategoriaReporte, type ObjetivoReporte } from "@/services/reportesService";

export default function CrearReporte() {
  const { usuarioActual } = useAuth();
  const params = useLocalSearchParams<{ idUsuario?: string; idPublicacion?: string; demostracion?: string }>();
  const valor = params.idUsuario ?? params.idPublicacion;
  const id = typeof valor === "string" && /^[1-9][0-9]*$/.test(valor) ? Number(valor) : NaN;
  const identidad = usuarioActual?.identidad.id;
  if (!identidad) return null;
  if (!Number.isSafeInteger(id) || Boolean(params.idUsuario) === Boolean(params.idPublicacion)) {
    return <Text>Abre el reporte desde una publicación o un integrante.</Text>;
  }
  const objetivo: ObjetivoReporte = { tipo: params.idUsuario ? "usuario" : "publicacion", id };
  return <Formulario key={identidad + objetivo.tipo + id} identidad={identidad} objetivo={objetivo} demostracion={params.demostracion === "1"} />;
}

function Formulario({ identidad, objetivo, demostracion }: { identidad: string; objetivo: ObjetivoReporte; demostracion: boolean }) {
  const [categoria, setCategoria] = useState<CategoriaReporte | "">("");
  const [descripcion, setDescripcion] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const solicitud = useRef<{ firma: string; clave: string } | null>(null);
  const ocupado = useRef(false);
  const vigente = useRef(0);
  useFocusEffect(useCallback(() => {
    vigente.current++;
    return () => { vigente.current++; };
  }, []));

  async function enviar() {
    if (ocupado.current || demostracion) return;
    const cuerpo = prepararReporte(objetivo, categoria, descripcion);
    if (!cuerpo) { setError("Selecciona una categoría y escribe entre 1 y 1.000 caracteres."); return; }
    const firma = JSON.stringify(cuerpo);
    if (solicitud.current?.firma !== firma) {
      solicitud.current = { firma, clave: "reporte_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2) };
    }
    ocupado.current = true;
    setEnviando(true);
    setError("");
    const turno = vigente.current;
    try {
      const resultado = await enviarReporte(objetivo, categoria, descripcion, identidad, solicitud.current!.clave);
      if (turno !== vigente.current) return;
      if (resultado.exito) setEnviado(true);
      else setError(resultado.estadoHttp === 403
        ? "Para reportar necesitas el correo confirmado. El aviso debe ser ajeno o debes tener una relación previa con ese usuario."
        : resultado.codigo === "red" || resultado.codigo === "tiempo_agotado"
          ? "No pudimos confirmar el envío. Revisa Mis reportes o reintenta con el mismo texto."
          : resultado.error);
    } catch {
      if (turno === vigente.current) setError("No pudimos confirmar el envío. Revisa Mis reportes antes de intentarlo nuevamente.");
    } finally {
      ocupado.current = false;
      setEnviando(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ headerShown: true, title: "Enviar reporte", headerTintColor: "#4F46E5" }} />
      {enviado ? <Text accessibilityRole="alert">Reporte enviado. Puedes consultar su estado en Mis reportes.</Text> : (
        <>
          <Text style={styles.titulo}>{objetivo.tipo === "usuario" ? "Reportar usuario" : "Reportar publicación"} #{objetivo.id}</Text>
          {demostracion ? <Text>Este aviso es de demostración. Puedes explorar el formulario; el envío estará disponible con publicaciones reales.</Text> : null}
          <Text>Categoría</Text>
          {CATEGORIAS_REPORTE.map(opcion => (
            <CustomButton key={opcion} titulo={opcion} variante={categoria === opcion ? "solido" : "contorno"}
              deshabilitado={enviando} onPress={() => setCategoria(opcion)} />
          ))}
          <Text>Descripción</Text>
          <TextInput accessibilityLabel="Descripción del reporte" multiline editable={!enviando}
            value={descripcion} onChangeText={setDescripcion} style={styles.entrada}
            placeholder="Describe lo ocurrido" />
          <Text>{Array.from(descripcion.trim()).length}/1.000 caracteres</Text>
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <CustomButton titulo="Enviar reporte" onPress={enviar} cargando={enviando} deshabilitado={demostracion} />
        </>
      )}
      <CustomButton titulo="Mis reportes" variante="contorno" deshabilitado={enviando} onPress={() => router.push("/reportes")} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenido: { padding: 20, gap: 12, backgroundColor: "#F9FAFB", flexGrow: 1 },
  titulo: { fontSize: 22, fontWeight: "700", color: "#111827" },
  entrada: { minHeight: 140, padding: 12, borderWidth: 1, borderColor: "#9CA3AF", borderRadius: 10, backgroundColor: "white", textAlignVertical: "top", color: "#111827" },
  error: { color: "#B42318" },
});
