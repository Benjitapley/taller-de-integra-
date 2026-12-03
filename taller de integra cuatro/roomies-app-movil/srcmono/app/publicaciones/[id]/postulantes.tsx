import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { CustomButton } from '@/components/CustomButton';
import { CustomInput } from '@/components/CustomInput';
import { configPorEstadoPostulacion } from '@/constants/estadoPostulacion';
import { paletaPublicacion } from '@/constants/origenPublicacion';
import { usePostulantes, type ResultadoAccion } from '@/hooks/usePostulantes';
import {
  decisionesPosibles,
  MAX_LARGO_MOTIVO_DECISION,
  type DecisionDueno,
} from '@/services/postulacionesService';
import { colors } from '@/theme/colors';
import { mensajeDeError } from '@/types/erroresServidor';
import type { EstadoPostulacion, Postulante } from '@/types/Postulacion';

// M4S3-C04: el dueño de un aviso gestiona sus postulantes.
// - Lista paginada con filtro por estado (GET /api/publicaciones/{id}/postulantes).
// - Pendiente: preseleccionar o rechazar. Preseleccionada: aceptar o rechazar
//   (PATCH /api/postulaciones/{id}/estado). Rechazar exige un motivo.
// - Lo que se ve es lo que dice el servidor: tras cada decisión se vuelve a leer la lista y
//   los cupos. Una aceptación con ingreso pendiente (202) no se muestra como Aceptada hasta
//   que el servidor la confirma.

const FILTROS: { clave: EstadoPostulacion | null; etiqueta: string }[] = [
  { clave: null, etiqueta: 'Todas' },
  { clave: 'Pendiente', etiqueta: 'Pendientes' },
  { clave: 'Preseleccionada', etiqueta: 'Preseleccionadas' },
  { clave: 'Aceptada', etiqueta: 'Aceptadas' },
  { clave: 'Rechazada', etiqueta: 'Rechazadas' },
  { clave: 'Cancelada', etiqueta: 'Canceladas' },
];

const ETIQUETA_ESTADO: Record<EstadoPostulacion, string> = {
  Pendiente: 'Pendiente',
  Preseleccionada: 'Preseleccionada',
  Aceptada: 'Aceptada',
  Rechazada: 'Rechazada',
  Cancelada: 'Cancelada',
};

const TEXTO_BOTON: Record<DecisionDueno, string> = {
  Preseleccionada: 'Preseleccionar',
  Aceptada: 'Aceptar',
  Rechazada: 'Rechazar',
};

function formatoFecha(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  return fecha.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function Mensaje({
  icono,
  titulo,
  texto,
  children,
}: {
  icono: React.ComponentProps<typeof Ionicons>['name'];
  titulo: string;
  texto: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.vacio}>
      <Ionicons name={icono} size={40} color={colors.primary} />
      <Text style={styles.vacioTitulo}>{titulo}</Text>
      <Text style={styles.vacioTexto}>{texto}</Text>
      {children ? <View style={styles.vacioBoton}>{children}</View> : null}
    </View>
  );
}

export default function PostulantesDelAviso() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const idPublicacion = Number(id);

  const {
    estado,
    postulantes,
    mensajeError,
    filtro,
    cambiarFiltro,
    reintentar,
    hayMas,
    cargandoMas,
    errorMas,
    cargarMas,
    cupos,
    idProcesando,
    enConfirmacion,
    decidir,
  } = usePostulantes(idPublicacion);

  const [rechazando, setRechazando] = useState<Postulante | null>(null);
  const [motivo, setMotivo] = useState('');
  const [errorMotivo, setErrorMotivo] = useState<string | undefined>();

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const opcionesHeader = {
    headerShown: true,
    title: 'Postulantes',
    headerTintColor: colors.primary,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: colors.background },
    headerLeft: () => (
      <Pressable onPress={volver} hitSlop={12} accessibilityLabel="Volver" style={{ paddingHorizontal: 12 }}>
        <Ionicons name="arrow-back" size={24} color={colors.primary} />
      </Pressable>
    ),
  };

  const ocupado = idProcesando !== null || enConfirmacion.length > 0;

  const avisar = (accion: ResultadoAccion | null, decision: DecisionDueno) => {
    if (!accion) return;
    if (!accion.exito) {
      Alert.alert('No se pudo aplicar la decisión', accion.mensaje);
      return;
    }
    if (decision === 'Aceptada') {
      Alert.alert(
        accion.pendiente ? 'Confirmando el ingreso' : 'Postulante aceptado',
        accion.pendiente
          ? 'Aún estamos confirmando su ingreso al arriendo. Revisa esta lista en unos minutos: no se muestra como aceptado hasta que el servidor lo confirme.'
          : 'La persona ya ingresó al arriendo.',
      );
    }
  };

  const aplicar = async (postulante: Postulante, decision: DecisionDueno, texto?: string) => {
    const accion = await decidir(postulante, decision, texto);
    avisar(accion, decision);
  };

  const pedirDecision = (postulante: Postulante, decision: DecisionDueno) => {
    if (decision === 'Rechazada') {
      setMotivo('');
      setErrorMotivo(undefined);
      setRechazando(postulante);
      return;
    }
    const nombre = postulante.nombre ?? `la persona #${postulante.idUsuario}`;
    const aceptar = decision === 'Aceptada';
    Alert.alert(
      aceptar ? 'Aceptar postulante' : 'Preseleccionar postulante',
      aceptar
        ? `${nombre} ingresará al arriendo y ocupará un cupo. Esta acción no se puede deshacer desde la app.`
        : `${nombre} quedará preseleccionada. Después podrás aceptarla o rechazarla.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: aceptar ? 'Aceptar' : 'Preseleccionar', onPress: () => void aplicar(postulante, decision) },
      ],
    );
  };

  const confirmarRechazo = () => {
    if (!rechazando) return;
    const texto = motivo.trim();
    if (!texto) {
      setErrorMotivo('Indica un motivo para rechazar.');
      return;
    }
    if (texto.length > MAX_LARGO_MOTIVO_DECISION) {
      setErrorMotivo(`El motivo admite hasta ${MAX_LARGO_MOTIVO_DECISION} caracteres.`);
      return;
    }
    const postulante = rechazando;
    setRechazando(null);
    void aplicar(postulante, 'Rechazada', texto);
  };

  if (!Number.isInteger(idPublicacion) || idPublicacion <= 0) {
    return (
      <>
        <Stack.Screen options={opcionesHeader} />
        <Mensaje icono="alert-circle-outline" titulo="Publicación no válida" texto="No pudimos identificar el aviso.">
          <CustomButton titulo="Volver" onPress={volver} />
        </Mensaje>
      </>
    );
  }

  if (estado === 'cargando') {
    return (
      <>
        <Stack.Screen options={opcionesHeader} />
        <View style={styles.vacio}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.vacioTexto}>Cargando postulantes…</Text>
        </View>
      </>
    );
  }

  if (estado === 'error') {
    return (
      <>
        <Stack.Screen options={opcionesHeader} />
        <Mensaje
          icono="cloud-offline-outline"
          titulo="No pudimos cargar los postulantes"
          texto={mensajeError ?? 'Inténtalo otra vez en un momento.'}
        >
          <CustomButton titulo="Reintentar" onPress={reintentar} />
          <CustomButton titulo="Volver" variante="contorno" onPress={volver} />
        </Mensaje>
      </>
    );
  }

  const textoCupos = cupos
    ? cupos.cerrada
      ? 'Aviso cerrado: ya no se pueden aceptar postulantes.'
      : cupos.disponibles !== null
        ? `Cupos disponibles: ${cupos.disponibles} de ${cupos.totales}`
        : `Capacidad: ${cupos.totales}`
    : null;
  const sinCupos = !!cupos && !cupos.cerrada && cupos.disponibles === 0;

  return (
    <>
      <Stack.Screen options={opcionesHeader} />
      <ScrollView style={styles.pantalla} contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        {textoCupos ? (
          <View style={styles.aviso}>
            <Ionicons name="people-outline" size={18} color={colors.primary} />
            <Text style={styles.avisoTexto}>{textoCupos}</Text>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtros}>
          {FILTROS.map((f) => {
            const activo = filtro === f.clave;
            return (
              <Pressable
                key={f.etiqueta}
                onPress={() => cambiarFiltro(f.clave)}
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                style={[styles.chip, activo && styles.chipActivo]}
              >
                <Text style={[styles.chipTexto, activo && styles.chipTextoActivo]}>{f.etiqueta}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {postulantes.length === 0 ? (
          <Mensaje
            icono="person-outline"
            titulo={filtro ? 'Sin postulantes en este estado' : 'Aún no hay postulantes'}
            texto={
              filtro
                ? 'Prueba con otro filtro.'
                : 'Cuando alguien postule a tu aviso, podrás revisarlo aquí.'
            }
          />
        ) : (
          postulantes.map((p) => {
            const config = configPorEstadoPostulacion[p.estado];
            const confirmando = enConfirmacion.includes(p.idPostulacion);
            const procesando = idProcesando === p.idPostulacion;
            const acciones = cupos?.cerrada ? [] : decisionesPosibles(p.estado);
            const fecha = formatoFecha(p.fechaPostulacion);
            return (
              <View key={p.idPostulacion} style={styles.tarjeta}>
                <View style={styles.fila}>
                  {p.fotoUrl ? (
                    <Image source={{ uri: p.fotoUrl }} style={styles.foto} />
                  ) : (
                    <View style={[styles.foto, styles.fotoVacia]}>
                      <Ionicons name="person-outline" size={24} color={colors.primary} />
                    </View>
                  )}
                  <View style={styles.datos}>
                    <Text style={styles.nombre} numberOfLines={1}>
                      {p.nombre ?? `Postulante #${p.idUsuario}`}
                      {p.edad !== undefined ? `, ${p.edad}` : ''}
                    </Text>
                    {fecha ? <Text style={styles.detalle}>Postuló el {fecha}</Text> : null}
                    <View style={[styles.insignia, { backgroundColor: config.fondo }]}>
                      <Text style={[styles.insigniaTexto, { color: config.color }]}>
                        {ETIQUETA_ESTADO[p.estado]}
                      </Text>
                    </View>
                  </View>
                </View>

                {confirmando || p.incorporacionPendiente ? (
                  <View style={styles.confirmando}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.confirmandoTexto}>Confirmando el ingreso al arriendo…</Text>
                  </View>
                ) : null}

                {p.motivo ? <Text style={styles.motivo}>Motivo: {p.motivo}</Text> : null}

                {acciones.length > 0 && !confirmando ? (
                  <View style={styles.acciones}>
                    {acciones.map((decision) => (
                      <CustomButton
                        key={decision}
                        titulo={procesando ? 'Procesando…' : TEXTO_BOTON[decision]}
                        variante={decision === 'Rechazada' ? 'contorno' : 'solido'}
                        deshabilitado={ocupado || (decision === 'Aceptada' && sinCupos)}
                        onPress={() => pedirDecision(p, decision)}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })
        )}

        {errorMas ? <Text style={styles.errorMas}>{mensajeDeError(errorMas)}</Text> : null}
        {hayMas ? (
          <View style={styles.acciones}>
            <CustomButton
              titulo={cargandoMas ? 'Cargando…' : errorMas ? 'Reintentar' : 'Ver más postulantes'}
              variante="contorno"
              deshabilitado={cargandoMas}
              onPress={() => void cargarMas()}
            />
          </View>
        ) : null}
      </ScrollView>

      <Modal visible={rechazando !== null} transparent animationType="fade" onRequestClose={() => setRechazando(null)}>
        <View style={styles.fondoModal}>
          <View style={styles.modal}>
            <Text style={styles.modalTitulo}>Rechazar postulación</Text>
            <Text style={styles.modalTexto}>
              La persona verá este motivo. Es obligatorio y admite hasta {MAX_LARGO_MOTIVO_DECISION} caracteres.
            </Text>
            <CustomInput
              etiqueta="Motivo"
              icono="chatbox-ellipses-outline"
              value={motivo}
              onChangeText={(texto) => {
                setMotivo(texto);
                setErrorMotivo(undefined);
              }}
              multilinea
              maxLength={MAX_LARGO_MOTIVO_DECISION}
              error={errorMotivo}
              ayuda={`${motivo.length} de ${MAX_LARGO_MOTIVO_DECISION}`}
            />
            <View style={styles.acciones}>
              <CustomButton titulo="Rechazar" onPress={confirmarRechazo} />
              <CustomButton titulo="Cancelar" variante="contorno" onPress={() => setRechazando(null)} />
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colors.background },
  contenido: { padding: 16, paddingBottom: 32 },
  aviso: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: paletaPublicacion.fondoSuave,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  avisoTexto: { flex: 1, fontSize: 14, fontWeight: '600', color: paletaPublicacion.textoPrincipal },
  filtros: { gap: 8, paddingBottom: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
  },
  chipActivo: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipTexto: { fontSize: 13, color: paletaPublicacion.textoPrincipal },
  chipTextoActivo: { color: '#FFFFFF', fontWeight: '700' },
  tarjeta: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    marginBottom: 12,
  },
  fila: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  foto: { width: 56, height: 56, borderRadius: 28 },
  fotoVacia: { alignItems: 'center', justifyContent: 'center', backgroundColor: paletaPublicacion.fondoSuave },
  datos: { flex: 1 },
  nombre: { fontSize: 16, fontWeight: '700', color: paletaPublicacion.textoPrincipal },
  detalle: { fontSize: 12, color: paletaPublicacion.textoSecundario, marginTop: 2 },
  insignia: {
    alignSelf: 'flex-start',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginTop: 6,
  },
  insigniaTexto: { fontSize: 12, fontWeight: '700' },
  confirmando: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  confirmandoTexto: { flex: 1, fontSize: 13, color: paletaPublicacion.textoSecundario },
  motivo: { fontSize: 13, color: paletaPublicacion.textoSecundario, marginTop: 10 },
  acciones: { gap: 8, marginTop: 12 },
  errorMas: { fontSize: 13, color: '#B91C1C', textAlign: 'center', marginTop: 4 },
  vacio: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  vacioTitulo: {
    fontSize: 18,
    fontWeight: '700',
    color: paletaPublicacion.textoPrincipal,
    marginTop: 12,
    marginBottom: 6,
    textAlign: 'center',
  },
  vacioTexto: { fontSize: 14, color: paletaPublicacion.textoSecundario, textAlign: 'center', marginBottom: 20 },
  vacioBoton: { width: '100%', gap: 10 },
  fondoModal: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 20 },
  modal: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 18 },
  modalTitulo: { fontSize: 18, fontWeight: '700', color: paletaPublicacion.textoPrincipal, marginBottom: 6 },
  modalTexto: { fontSize: 13, color: paletaPublicacion.textoSecundario, marginBottom: 12 },
});
