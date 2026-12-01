import { useCallback, useRef, useState } from "react";
import { Text, View, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { colors } from "@/theme/colors";
import { paletaPublicacion } from "@/constants/origenPublicacion";
import { CustomButton } from "@/components/CustomButton";
import BuscadorPublicaciones from '@/components/BuscadorPublicaciones';
import BuscadorPersonas from '@/components/BuscadorPersonas';
import { obtenerPublicaciones } from "@/services/publicacionesService";
import type { Publicacion } from "@/types/Publicacion";

export default function Buscar() {
  const router = useRouter();
  const [tab, setTab] = useState<'arriendos' | 'personas'>('arriendos');
  const [consulta, setConsulta] = useState({ texto: "", demora: 0 });
  const [publicaciones, setPublicaciones] = useState<Publicacion[]>([]);
  const [siguienteOffset, setSiguienteOffset] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState(false);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorPagina, setErrorPagina] = useState(false);
  const consultaActual = useRef<symbol | null>(null);
  const paginaEnCurso = useRef(false);

  useFocusEffect(useCallback(() => {
    if (tab !== 'arriendos') return;
    const solicitud = Symbol();
    consultaActual.current = solicitud;
    paginaEnCurso.current = false;
    setCargando(true);
    setErrorCarga(false);
    setSiguienteOffset(null);
    setCargandoMas(false);
    setErrorPagina(false);
    setPublicaciones([]);
    const espera = setTimeout(() => {
      obtenerPublicaciones(consulta.texto)
        .then((pagina) => {
          if (consultaActual.current !== solicitud) return;
          setPublicaciones(pagina.publicaciones);
          setSiguienteOffset(pagina.siguienteOffset);
        })
        .catch(() => { if (consultaActual.current === solicitud) setErrorCarga(true); })
        .finally(() => { if (consultaActual.current === solicitud) setCargando(false); });
    }, consulta.demora);
    return () => {
      clearTimeout(espera);
      consultaActual.current = null;
    };
  }, [consulta, tab]));

  async function cargarMas() {
    const solicitud = consultaActual.current;
    if (!solicitud || siguienteOffset === null || paginaEnCurso.current) return;
    paginaEnCurso.current = true;
    setCargandoMas(true);
    setErrorPagina(false);
    try {
      const pagina = await obtenerPublicaciones(consulta.texto, siguienteOffset);
      if (consultaActual.current !== solicitud) return;
      setPublicaciones((anteriores) => {
        const combinadas = new Map(anteriores.map((aviso) => [aviso.idPublicacion, aviso]));
        for (const aviso of pagina.publicaciones) combinadas.set(aviso.idPublicacion, aviso);
        return [...combinadas.values()];
      });
      setSiguienteOffset(pagina.siguienteOffset);
    } catch {
      if (consultaActual.current === solicitud) setErrorPagina(true);
    } finally {
      if (consultaActual.current === solicitud) {
        paginaEnCurso.current = false;
        setCargandoMas(false);
      }
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, tab === 'arriendos' && styles.tabActiva]}
          onPress={() => setTab('arriendos')}
        >
          <Text style={[styles.tabTexto, tab === 'arriendos' && styles.tabTextoActivo]}>
            Arriendos
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, tab === 'personas' && styles.tabActiva]}
          onPress={() => setTab('personas')}
        >
          <Text style={[styles.tabTexto, tab === 'personas' && styles.tabTextoActivo]}>
            Personas
          </Text>
        </TouchableOpacity>
      </View>

      {tab === 'arriendos' ? (
        <ScrollView contentContainerStyle={{ padding: 16 }}>
          <BuscadorPublicaciones
            publicaciones={publicaciones}
            busquedaRemota={{ valor: consulta.texto, cambiar: (texto) => setConsulta({ texto, demora: 250 }) }}
            hayMasPaginas={siguienteOffset !== null}
            estadoListado={cargando ? <ActivityIndicator size="large" color={colors.primary} /> : errorCarga ? (
              <View style={styles.centrado}>
                <Text>No pudimos cargar las publicaciones.</Text>
                <CustomButton titulo="Reintentar" onPress={() => setConsulta({ texto: consulta.texto, demora: 0 })} />
              </View>
            ) : undefined}
            onAbrirPublicacion={(publicacion) => router.push({
              pathname: '/publicacion/[id]',
              params: { id: String(publicacion.idPublicacion), origen: 'catalogo' },
            })}
          />
          {siguienteOffset !== null && (
            <View style={styles.siguientePagina}>
              {errorPagina && <Text>No pudimos cargar más publicaciones.</Text>}
              <CustomButton
                titulo={errorPagina ? "Reintentar" : "Cargar más"}
                variante="contorno"
                cargando={cargandoMas}
                onPress={cargarMas}
              />
            </View>
          )}
        </ScrollView>
      ) : (
        <BuscadorPersonas />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centrado: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  siguientePagina: { gap: 8, marginTop: 12 },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActiva: { borderBottomColor: colors.primary },
  tabTexto: { color: paletaPublicacion.textoSecundario, fontWeight: '600' },
  tabTextoActivo: { color: colors.primary },
});
