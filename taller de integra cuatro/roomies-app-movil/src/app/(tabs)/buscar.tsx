import { useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Text, View, StyleSheet, ScrollView } from "react-native";
import { colors } from "@/theme/colors";
import { CustomButton } from "@/components/CustomButton";
import BuscadorPublicaciones from "@/components/BuscadorPublicaciones";
import { listarPublicaciones } from "@/services/publicacionesService";
import type { Publicacion } from "@/types/Publicacion";
import { FILTROS_VACIOS, type FiltrosSeleccionados } from "@/components/FiltrosModal";
import { unirPorId } from "@/utils/paginacionCursor";

export default function Buscar() {
  const router = useRouter();
  const [publicaciones, setPublicaciones] = useState<Publicacion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [siguienteCursor, setSiguienteCursor] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const [filtros, setFiltros] = useState<FiltrosSeleccionados>(FILTROS_VACIOS);
  const cursoresVisitados = useRef(new Set<string>());
  const idsVistos = useRef(new Set<number>());

  function reiniciarListado() {
    setPublicaciones([]);
    setCursor(null);
    setSiguienteCursor(null);
    setErrorCarga(false);
    setCargando(true);
    cursoresVisitados.current.clear();
    idsVistos.current.clear();
  }

  function manejarCambioBusqueda(texto: string) {
    setBusqueda(texto);
    reiniciarListado();
  }

  function manejarAplicacionFiltros(nuevosFiltros: FiltrosSeleccionados) {
    setFiltros(nuevosFiltros);
    reiniciarListado();
  }

  useEffect(() => {
    let activo = true;
    const cursorSolicitado = cursor;
    if (cursorSolicitado) cursoresVisitados.current.add(cursorSolicitado);

    const personas = filtros.personas.includes("3 o más") ? "3" :
      filtros.personas.includes("2 personas") ? "2" :
      filtros.personas.includes("1 persona") ? "1" : undefined;

    void listarPublicaciones({
      consulta: busqueda.trim() || undefined,
      precioMax: filtros.precioMaximo ? Number(filtros.precioMaximo) : undefined,
      personas,
    }, cursorSolicitado)
      .then((resultado) => {
        if (!activo) return;
        if (!resultado.exito) {
          setErrorCarga(true);
          return;
        }

        const idsNuevos = resultado.publicaciones.filter((publicacion) => !idsVistos.current.has(publicacion.idPublicacion));
        resultado.publicaciones.forEach((publicacion) => idsVistos.current.add(publicacion.idPublicacion));
        setPublicaciones((anteriores) => unirPorId(anteriores, resultado.publicaciones, (publicacion) => publicacion.idPublicacion));
        const cursorSiguienteValido = resultado.siguienteCursor &&
          idsNuevos.length > 0 &&
          resultado.siguienteCursor !== cursorSolicitado &&
          !cursoresVisitados.current.has(resultado.siguienteCursor)
          ? resultado.siguienteCursor
          : null;
        setSiguienteCursor(cursorSiguienteValido);
        setErrorCarga(false);
      })
      .catch(() => { if (activo) setErrorCarga(true); })
      .finally(() => { if (activo) setCargando(false); });

    return () => { activo = false; };
  }, [cursor, intento, busqueda, filtros.precioMaximo, filtros.personas]);

  function cargarSiguiente() {
    if (!cargando && siguienteCursor) {
      setCargando(true);
      setCursor(siguienteCursor);
    }
  }

  function reintentar() {
    setCargando(true);
    setErrorCarga(false);
    setIntento((actual) => actual + 1);
  }

  const errorPrimeraPagina = errorCarga && publicaciones.length === 0;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.contenido}>
        {cargando && publicaciones.length === 0 ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : errorPrimeraPagina ? (
          <View style={styles.centrado}>
            <Text>No pudimos cargar las publicaciones.</Text>
            <CustomButton titulo="Reintentar" onPress={reintentar} />
          </View>
        ) : (
          <>
            <BuscadorPublicaciones
              publicaciones={publicaciones}
              busqueda={busqueda}
              onCambiarBusqueda={manejarCambioBusqueda}
              filtros={filtros}
              onAplicarFiltros={manejarAplicacionFiltros}
              onAbrirPublicacion={(publicacion) => router.push({
                pathname: "/publicacion/[id]",
                params: { id: String(publicacion.idPublicacion), origen: "catalogo" },
              })}
            />
            {errorCarga ? (
              <View style={styles.centrado}>
                <Text>No pudimos cargar más publicaciones.</Text>
                <CustomButton titulo="Reintentar" variante="contorno" onPress={reintentar} />
              </View>
            ) : siguienteCursor ? (
              <CustomButton titulo="Cargar más publicaciones" onPress={cargarSiguiente} deshabilitado={cargando} />
            ) : cargando ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : publicaciones.length > 0 ? (
              <Text style={styles.finLista}>Ya viste todas las publicaciones.</Text>
            ) : null}
            {cargando && publicaciones.length > 0 ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centrado: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12, paddingVertical: 24 },
  contenido: { padding: 16, gap: 12 },
  finLista: { textAlign: "center", color: "#6B7280", paddingVertical: 12 },
});
