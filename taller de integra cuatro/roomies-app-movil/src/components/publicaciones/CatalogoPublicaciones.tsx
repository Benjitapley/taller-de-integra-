import { useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Text, View, StyleSheet, ScrollView } from "react-native";
import AppHeader from "@/components/AppHeader";
import { CustomButton } from "@/components/CustomButton";
import BuscadorPublicaciones from "@/components/BuscadorPublicaciones";
import { FILTROS_VACIOS, type FiltrosSeleccionados } from "@/components/FiltrosModal";
import { listarPublicaciones } from "@/services/publicacionesService";
import type { Publicacion } from "@/types/Publicacion";
import { unirPorId } from "@/utils/paginacionCursor";
import { colors } from "@/theme/colors";

interface Props {
  mostrarEncabezado?: boolean;
  mostrarControlesBusqueda?: boolean;
  /** En Buscar se cargan resultados solo cuando la persona presiona Buscar. */
  requiereBusqueda?: boolean;
}

/** Catálogo compartido por Inicio y Buscar, con búsqueda, filtros y cursor. */
export default function CatalogoPublicaciones({
  mostrarEncabezado = false,
  mostrarControlesBusqueda = true,
  requiereBusqueda = false,
}: Props) {
  const router = useRouter();
  const [publicaciones, setPublicaciones] = useState<Publicacion[]>([]);
  const [cargando, setCargando] = useState(!requiereBusqueda);
  const [errorCarga, setErrorCarga] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [siguienteCursor, setSiguienteCursor] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const [consulta, setConsulta] = useState("");
  const [filtros, setFiltros] = useState<FiltrosSeleccionados>(FILTROS_VACIOS);
  const [busquedaIniciada, setBusquedaIniciada] = useState(!requiereBusqueda);
  const cursoresVisitados = useRef(new Set<string>());
  const idsVistos = useRef(new Set<number>());
  const consultaEditada = busqueda.trim();

  const hayFiltrosActivos = Boolean(
    filtros.precioMinimo || filtros.precioMaximo || filtros.cuposDisponibles ||
    filtros.idRegion || filtros.idComuna || filtros.tipoVivienda || filtros.mascota,
  );

  useEffect(() => {
    if (requiereBusqueda) return;
    const temporizador = setTimeout(() => {
      const texto = busqueda.trim();
      if (texto === consulta) return;
      setCursor(null);
      setSiguienteCursor(null);
      setConsulta(texto);
      setIntento((actual) => actual + 1);
    }, 300);
    return () => clearTimeout(temporizador);
  }, [busqueda, consulta, requiereBusqueda]);

  function manejarCambioBusqueda(texto: string) {
    setBusqueda(texto);
    if (requiereBusqueda) {
      reiniciarListado(false);
      return;
    }
    if (texto.trim() === consulta) return;

    const iniciarBusca = !requiereBusqueda || Boolean(texto.trim()) || hayFiltrosActivos;
    setBusquedaIniciada(iniciarBusca);
    setPublicaciones([]);
    setSiguienteCursor(null);
    setErrorCarga(false);
    setCargando(iniciarBusca);
    cursoresVisitados.current.clear();
    idsVistos.current.clear();
  }

  function reiniciarListado(iniciarBusca: boolean) {
    setPublicaciones([]);
    setCursor(null);
    setSiguienteCursor(null);
    setErrorCarga(false);
    setBusquedaIniciada(iniciarBusca);
    setCargando(iniciarBusca);
    cursoresVisitados.current.clear();
    idsVistos.current.clear();
  }

  function manejarAplicacionFiltros(nuevosFiltros: FiltrosSeleccionados) {
    setFiltros(nuevosFiltros);
    const filtrosNuevoActivos = Boolean(
      nuevosFiltros.precioMinimo || nuevosFiltros.precioMaximo || nuevosFiltros.cuposDisponibles ||
      nuevosFiltros.idRegion || nuevosFiltros.idComuna || nuevosFiltros.tipoVivienda || nuevosFiltros.mascota,
    );
    const iniciarBusca = !requiereBusqueda && (Boolean(busqueda.trim()) || filtrosNuevoActivos);
    reiniciarListado(iniciarBusca);
    if (!requiereBusqueda) setIntento((actual) => actual + 1);
  }

  function ejecutarBusqueda() {
    if (!busqueda.trim() && !hayFiltrosActivos) return;

    setConsulta(busqueda.trim());
    reiniciarListado(true);
    setIntento((actual) => actual + 1);
  }

  useEffect(() => {
    if (consultaEditada !== consulta || (requiereBusqueda && !busquedaIniciada)) return;

    let activo = true;
    const cursorSolicitado = cursor;
    if (cursorSolicitado) cursoresVisitados.current.add(cursorSolicitado);

    void listarPublicaciones({
      consulta: consulta || undefined,
      precioMin: filtros.precioMinimo ? Number(filtros.precioMinimo) : undefined,
      precioMax: filtros.precioMaximo ? Number(filtros.precioMaximo) : undefined,
      cuposDisponibles: filtros.cuposDisponibles ? Number(filtros.cuposDisponibles) : undefined,
      idRegion: filtros.idRegion ? Number(filtros.idRegion) : undefined,
      idComuna: filtros.idComuna ? Number(filtros.idComuna) : undefined,
      tipoVivienda: filtros.tipoVivienda || undefined,
      mascota: filtros.mascota || undefined,
    }, cursorSolicitado)
      .then((resultado) => {
        if (!activo) return;
        if (!resultado.exito) {
          setErrorCarga(true);
          return;
        }

        const idsNuevos = resultado.publicaciones.filter((p) => !idsVistos.current.has(p.idPublicacion));
        resultado.publicaciones.forEach((p) => idsVistos.current.add(p.idPublicacion));
        setPublicaciones((anteriores) => unirPorId(anteriores, resultado.publicaciones, (p) => p.idPublicacion));
        const siguienteValido = resultado.siguienteCursor && idsNuevos.length > 0 &&
          resultado.siguienteCursor !== cursorSolicitado &&
          !cursoresVisitados.current.has(resultado.siguienteCursor)
          ? resultado.siguienteCursor
          : null;
        setSiguienteCursor(siguienteValido);
        setErrorCarga(false);
      })
      .catch(() => { if (activo) setErrorCarga(true); })
      .finally(() => { if (activo) setCargando(false); });

    return () => { activo = false; };
  }, [cursor, intento, consulta, consultaEditada, busquedaIniciada, requiereBusqueda,
    filtros.precioMinimo, filtros.precioMaximo, filtros.cuposDisponibles,
    filtros.idRegion, filtros.idComuna, filtros.tipoVivienda, filtros.mascota]);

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
      <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
        {mostrarEncabezado ? <AppHeader /> : null}
        <BuscadorPublicaciones
          publicaciones={publicaciones}
          busqueda={busqueda}
          onCambiarBusqueda={manejarCambioBusqueda}
          filtros={filtros}
          onAplicarFiltros={manejarAplicacionFiltros}
          busquedaIniciada={busquedaIniciada}
          cargando={cargando}
          errorCarga={errorPrimeraPagina}
          mostrarControlesBusqueda={mostrarControlesBusqueda}
          onBuscar={requiereBusqueda ? ejecutarBusqueda : undefined}
          onAbrirPublicacion={(publicacion) => router.push({
            pathname: "/publicacion/[id]",
            params: { id: String(publicacion.idPublicacion), origen: "catalogo" },
          })}
        />
        {cargando && publicaciones.length === 0 ? <ActivityIndicator size="large" color={colors.primary} /> : null}
        {errorPrimeraPagina ? (
          <View style={styles.centrado}>
            <Text>No pudimos cargar las publicaciones.</Text>
            <CustomButton titulo="Reintentar" onPress={reintentar} />
          </View>
        ) : errorCarga && publicaciones.length > 0 ? (
          <View style={styles.centrado}>
            <Text>No pudimos cargar más publicaciones.</Text>
            <CustomButton titulo="Reintentar" variante="contorno" onPress={reintentar} />
          </View>
        ) : siguienteCursor ? (
          <CustomButton titulo="Cargar más publicaciones" onPress={cargarSiguiente} deshabilitado={cargando} />
        ) : cargando ? (
          null
        ) : publicaciones.length > 0 ? (
          <Text style={styles.finLista}>Ya viste todas las publicaciones.</Text>
        ) : null}
        {cargando && publicaciones.length > 0 ? <ActivityIndicator size="small" color={colors.primary} /> : null}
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
