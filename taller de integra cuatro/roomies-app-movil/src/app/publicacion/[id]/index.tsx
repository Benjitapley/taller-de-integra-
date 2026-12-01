import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { colors } from '@/theme/colors';
import { CustomButton } from '@/components/CustomButton';
import { CustomInput } from '@/components/CustomInput';
import { usuariosMock } from '@/mocks';
import { obtenerPublicacionPorId } from '@/services/publicacionesService';
import type { Publicacion } from '@/types/Publicacion';
import { useAuth } from '@/hooks/useAuth';
import { MAX_LARGO_MOTIVO_POSTULACION, postularConVerificacion } from '@/services/postulacionesService';
import { mensajeDePostulacion } from '@/types/erroresServidor';
import { TITULO_PUBLICACION, configPorEstado, configPorOrigen, ctaPorOrigen, estiloPorTipo, paletaPublicacion } from '@/constants/origenPublicacion';

const MI_POSTULACION_LISTA = true;

function formatoPrecio(precio: number): string {
    return `$${String(precio).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} CLP`;
}

export default function PublicacionDetallePantalla() {
    const { id } = useLocalSearchParams<{ id: string }>();
    return <DetallePublicacion key={id} id={id} />;
}

function DetallePublicacion({ id }: { id: string }) {
    const router = useRouter();
    const { estaAutenticado, cerrarSesion } = useAuth();
    const [postulando, setPostulando] = useState(false);
    const [postulada, setPostulada] = useState(false);
    const [motivo, setMotivo] = useState('');
    const postulandoRef = useRef(false); // evita el doble toque antes del re-render
    const [publicacion, setPublicacion] = useState<Publicacion | null>(null);
    const [cargando, setCargando] = useState(true);
    const [errorCarga, setErrorCarga] = useState(false);
    const [intento, setIntento] = useState(0);

    useEffect(() => {
        let activo = true;
        obtenerPublicacionPorId(id)
            .then((datos) => { if (activo) setPublicacion(datos); })
            .catch(() => { if (activo) setErrorCarga(true); })
            .finally(() => { if (activo) setCargando(false); });
        return () => { activo = false; };
    }, [id, intento]);

    const opcionesHeader = {
        headerShown: true,
        title: 'Publicación',
        headerTintColor: colors.primary,
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerLeft: () => (
            <Pressable
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
                hitSlop={12}
                accessibilityLabel="Volver"
                style={{ paddingHorizontal: 12 }}
            >
                <Ionicons name="arrow-back" size={24} color={colors.primary} />
            </Pressable>
        ),
    };

    if (cargando || errorCarga) {
        return (
            <View style={styles.vacio}>
                <Stack.Screen options={opcionesHeader} />
                {cargando ? <ActivityIndicator size="large" color={colors.primary} /> : (
                    <>
                        <Text style={styles.vacioTitulo}>No pudimos cargar la publicación</Text>
                        <CustomButton titulo="Reintentar" onPress={() => {
                            setCargando(true);
                            setErrorCarga(false);
                            setIntento((valor) => valor + 1);
                        }} />
                    </>
                )}
            </View>
        );
    }

    if (!publicacion) {
        return (
            <View style={styles.vacio}>
                <Stack.Screen options={opcionesHeader} />
                <Ionicons name="alert-circle-outline" size={40} color={colors.primary} />
                <Text style={styles.vacioTitulo}>No encontramos esta publicación</Text>
                <Text style={styles.vacioTexto}>
                    Puede que ya no esté disponible. Vuelve al listado para ver otras.
                </Text>
                <View style={styles.vacioBoton}>
                    <CustomButton titulo="Volver" onPress={() => router.back()} />
                </View>
            </View>
        );
    }

    const config = configPorOrigen[publicacion.tipo];
    const estilo = estiloPorTipo[publicacion.tipo];
    const estado = configPorEstado[publicacion.estado];
    const cta = ctaPorOrigen[publicacion.tipo];
    const cerrada = publicacion.estado === 'Cerrada';

    // M4-C10: postular a una publicación de Arrendador. Las reglas (cupos, postulación
    // repetida, publicación propia, correo confirmado) las valida el backend; aquí solo
    // se interpreta su respuesta. Un error nunca se trata como postulación exitosa.
    const postular = async () => {
        if (postulandoRef.current || !motivo.trim()) return;
        postulandoRef.current = true;
        setPostulando(true);

        // Ante un corte o tiempo agotado consulta "mis postulaciones" antes de dar error:
        // si el intento anterior sí llegó, no se pide una segunda postulación.
        const resultado = await postularConVerificacion(Number(id), motivo);

        postulandoRef.current = false;
        setPostulando(false);

        if (resultado.exito) {
            setPostulada(true);
            const mensaje = `Tu postulación quedó en estado ${resultado.datos.estado}.`;
            Alert.alert(
                'Postulación enviada',
                mensaje,
                MI_POSTULACION_LISTA
                    ? [
                          { text: 'Ahora no', style: 'cancel' },
                          {
                              text: 'Ver mi postulación',
                              onPress: () =>
                                   router.push(
                                      `/postulaciones?idPublicacion=${encodeURIComponent(String(id))}` as Href,
                                  ),
                          },
                      ]
                    : [{ text: 'Entendido' }],
            );
            return;
        }

        // /login solo existe sin sesión (Stack.Protected en app/_layout.tsx). Con una
        // sesión que el servicio rechazó no se puede navegar hasta allí: se cierra la
        // sesión y el guard lleva solo al login. Sin sesión se va directo.
        // (`sesion_no_disponible` es un fallo pasajero: no cierra nada y cae en el
        // aviso genérico de abajo.)
        if (resultado.codigo === 'sin_sesion' || resultado.codigo === 'no_autorizado') {
            Alert.alert('Inicia sesión', resultado.error, [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Iniciar sesión',
                    onPress: async () => {
                        if (!estaAutenticado) {
                            router.push('/login');
                            return;
                        }
                        const cierre = await cerrarSesion();
                        if (!cierre.exito && !cierre.sesionLocalCerrada) {
                            Alert.alert('No se pudo cerrar la sesión', cierre.error);
                        }
                    },
                },
            ]);
            return;
        }

        if (resultado.codigo === 'respuesta_invalida' && (resultado.estadoHttp ?? 0) < 300) {
            Alert.alert(
                'Revisa tu postulación',
                'No pudimos confirmar el resultado. Es posible que tu postulación se haya enviado: revísalo antes de volver a intentarlo.',
            );
            return;
        }

        // Los 409 y el 403 del contrato (4.2) traen un `codigo` distinto cada uno
        // (postulacion_duplicada, sin_cupos, publicacion_cerrada, reingreso_no_permitido,
        // estado_invalido, ya_pertenece_a_arriendo, sin_permiso, correo_no_verificado):
        // el mensaje sale de ese código, no de adivinar por el estado HTTP.
        if (resultado.codigo === 'red' || resultado.codigo === 'tiempo_agotado') {
            Alert.alert(
                'Revisa tu postulación',
                'No pudimos confirmar el resultado y es posible que tu postulación se haya enviado. Revisa Mis postulaciones antes de intentarlo otra vez.',
            );
            return;
        }
        Alert.alert('No se pudo postular', mensajeDePostulacion(resultado));
    };

    const accionPrincipal = () => {
        // Compartida no recibe postulaciones: su contacto depende de Match (TI2).
        if (publicacion.tipo !== 'Arrendador') {
            Alert.alert(cta.etiqueta, cta.avisoPendiente);
            return;
        }
        void postular();
    };
    // El campo del motivo solo aplica a avisos de Arrendador que aún admiten postular.
    const pedirMotivo = publicacion.tipo === 'Arrendador' && !cerrada && !postulada;
    const sinMotivo = pedirMotivo && !motivo.trim();
    const autor = usuariosMock.find((u) => u.idUsuario === publicacion.idUsuario);
    const cuposTexto =
        publicacion.cuposDisponibles > 0
            ? `${publicacion.cuposDisponibles} de ${publicacion.cuposTotales} cupos disponibles`
            : 'Sin cupos disponibles';

    return (
        <KeyboardAvoidingView
            style={styles.raiz}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <Stack.Screen options={opcionesHeader} />
            <ScrollView
                style={styles.container}
                contentContainerStyle={styles.contenido}
                keyboardShouldPersistTaps="handled"
            >
                {publicacion.imagenPrincipalUrl ? (
                    <Image
                        source={{ uri: publicacion.imagenPrincipalUrl }}
                        style={styles.imagen}
                        resizeMode="cover"
                    />
                ) : (
                    <View style={[styles.imagen, styles.imagenVacia]}>
                        <Ionicons name="image-outline" size={40} color={colors.primary} />
                    </View>
                )}

                <View style={styles.panel}>
                    <View style={styles.cabecera}>
                        <View style={styles.circulo}>
                            <Ionicons name={config.icono} size={24} color={colors.background} />
                        </View>
                        <View style={styles.cabeceraTexto}>
                            <Text style={styles.etiqueta}>{TITULO_PUBLICACION}</Text>
                            <Text style={styles.tipo}>{config.tipo}</Text>
                        </View>
                        <View style={[styles.chipEstado, { backgroundColor: estado.fondo }]}>
                            <Text style={[styles.chipEstadoTexto, { color: estado.color }]}>
                                {estado.texto}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.etiquetaTipo}>
                        <Ionicons name={estilo.icono} size={18} color={estilo.color} />
                        <Text style={[styles.etiquetaTipoTexto, { color: estilo.color }]}>{estilo.texto}</Text>
                    </View>

                    <Text style={styles.titulo}>{publicacion.titulo}</Text>
                    <Text style={styles.precio}>{formatoPrecio(publicacion.precio)}</Text>

                    <View style={styles.bloque}>
                        <View style={styles.datoFila}>
                            <Ionicons name="people" size={18} color={colors.primary} />
                            <Text style={styles.datoTexto}>{cuposTexto}</Text>
                        </View>
                        <View style={[styles.datoFila, styles.datoFilaUltima]}>
                            <Ionicons name="location" size={18} color={colors.primary} />
                            <Text style={styles.datoTexto}>{publicacion.ubicacion}</Text>
                        </View>
                    </View>

                    <Text style={styles.seccionTitulo}>Descripción</Text>
                    <Text style={styles.descripcion}>{publicacion.descripcion}</Text>

                    {autor ? (
                        <>
                            <Text style={styles.seccionTitulo}>Publicado por</Text>
                            <View style={styles.autor}>
                                {autor.fotoPerfilUrl ? (
                                    <Image source={{ uri: autor.fotoPerfilUrl }} style={styles.avatar} />
                                ) : (
                                    <Ionicons name="person-circle" size={48} color={colors.primary} />
                                )}
                                <View style={styles.autorTexto}>
                                    <View style={styles.autorNombreFila}>
                                        <Text style={styles.autorNombre}>{autor.nombre}</Text>
                                        {autor.estadoVerificacion === 'Verificada' ? (
                                            <Ionicons
                                                name="checkmark-circle"
                                                size={16}
                                                color={colors.primary}
                                                style={styles.autorVerificado}
                                            />
                                        ) : null}
                                    </View>
                                    <Text style={styles.autorRol}>{config.rolPublicador}</Text>
                                </View>
                                {autor.calificacionPromedio !== undefined ? (
                                    <View style={styles.calificacion}>
                                        <Ionicons name="star" size={16} color={colors.primary} />
                                        <Text style={styles.calificacionTexto}>
                                            {autor.calificacionPromedio.toFixed(1)}
                                        </Text>
                                    </View>
                                ) : null}
                            </View>
                        </>
                    ) : null}

                    {pedirMotivo ? (
                        <View style={styles.motivo}>
                            <CustomInput
                                etiqueta="Tu motivo para postular"
                                icono="chatbubble-ellipses-outline"
                                mostrarIconoInterior={false}
                                multilinea
                                value={motivo}
                                onChangeText={setMotivo}
                                maxLength={MAX_LARGO_MOTIVO_POSTULACION}
                                editable={!postulando}
                                placeholder="Cuéntale al arrendador por qué quieres este cupo"
                                ayuda={`Obligatorio. ${motivo.length}/${MAX_LARGO_MOTIVO_POSTULACION} caracteres.`}
                            />
                        </View>
                    ) : null}

                </View>
            </ScrollView>

            <View style={styles.pie}>
                <CustomButton
                    titulo={
                        cerrada ? 'Publicación cerrada' : postulada ? 'Postulación enviada' : cta.etiqueta
                    }
                    onPress={accionPrincipal}
                    cargando={postulando}
                    deshabilitado={cerrada || postulada || sinMotivo}
                />
                {!cerrada ? <Text style={styles.pieNota}>{cta.nota}</Text> : null}
            </View>
        </KeyboardAvoidingView>
    );
}

const styles = StyleSheet.create({
    raiz: {
        flex: 1,
    },
    motivo: {
        marginTop: 16,
    },
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    contenido: {
        paddingBottom: 16,
    },
    pie: {
        paddingHorizontal: 20,
        paddingTop: 12,
        paddingBottom: 32,
        backgroundColor: colors.background,
    },
    pieNota: {
        fontSize: 12,
        textAlign: 'center',
        color: paletaPublicacion.textoSecundario,
        marginTop: 8,
    },
    imagen: {
        width: '100%',
        height: 260,
    },
    imagenVacia: {
        backgroundColor: paletaPublicacion.fondoSuave,
        alignItems: 'center',
        justifyContent: 'center',
    },
    panel: {
        marginTop: -24,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        backgroundColor: colors.background,
        paddingHorizontal: 20,
        paddingTop: 20,
    },
    cabecera: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 14,
    },
    circulo: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 12,
    },
    cabeceraTexto: {
        flex: 1,
    },
    etiqueta: {
        fontSize: 17,
        fontWeight: '700',
        color: colors.primary,
    },
    tipo: {
        fontSize: 13,
        color: paletaPublicacion.textoSecundario,
        marginTop: 2,
    },
    chipEstado: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 12,
    },
    chipEstadoTexto: {
        fontSize: 12,
        fontWeight: '600',
    },
    etiquetaTipo: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 6,
    },
    etiquetaTipoTexto: {
        fontSize: 15,
        fontWeight: '700',
        marginLeft: 6,
    },
    titulo: {
        fontSize: 22,
        fontWeight: '700',
        color: paletaPublicacion.textoPrincipal,
        marginBottom: 6,
    },
    precio: {
        fontSize: 20,
        fontWeight: '700',
        color: colors.primary,
        marginBottom: 16,
    },
    bloque: {
        backgroundColor: paletaPublicacion.fondoSuave,
        borderRadius: 12,
        paddingHorizontal: 14,
        paddingVertical: 12,
        marginBottom: 8,
    },
    datoFila: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },
    datoFilaUltima: {
        marginBottom: 0,
    },
    datoTexto: {
        flex: 1,
        fontSize: 14,
        color: paletaPublicacion.textoPrincipal,
        marginLeft: 10,
    },
    seccionTitulo: {
        fontSize: 16,
        fontWeight: '700',
        color: paletaPublicacion.textoPrincipal,
        marginTop: 16,
        marginBottom: 8,
    },
    descripcion: {
        fontSize: 14,
        lineHeight: 21,
        color: paletaPublicacion.textoPrincipal,
    },
    autor: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: paletaPublicacion.fondoSuave,
        borderRadius: 12,
        padding: 12,
    },
    avatar: {
        width: 48,
        height: 48,
        borderRadius: 24,
    },
    autorTexto: {
        flex: 1,
        marginLeft: 12,
    },
    autorNombreFila: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    autorNombre: {
        fontSize: 15,
        fontWeight: '600',
        color: paletaPublicacion.textoPrincipal,
    },
    autorVerificado: {
        marginLeft: 4,
    },
    autorRol: {
        fontSize: 13,
        color: paletaPublicacion.textoSecundario,
        marginTop: 2,
    },
    calificacion: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    calificacionTexto: {
        fontSize: 14,
        fontWeight: '600',
        color: paletaPublicacion.textoPrincipal,
        marginLeft: 4,
    },
    vacio: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        backgroundColor: colors.background,
    },
    vacioTitulo: {
        fontSize: 18,
        fontWeight: '700',
        color: paletaPublicacion.textoPrincipal,
        marginTop: 12,
        marginBottom: 6,
        textAlign: 'center',
    },
    vacioTexto: {
        fontSize: 14,
        color: paletaPublicacion.textoSecundario,
        textAlign: 'center',
        marginBottom: 20,
    },
    vacioBoton: {
        width: '100%',
    },
});
