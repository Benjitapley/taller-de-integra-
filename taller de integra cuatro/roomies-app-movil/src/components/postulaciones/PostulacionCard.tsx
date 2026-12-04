import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { configPorEstadoPostulacion } from '@/constants/estadoPostulacion';
import { paletaPublicacion } from '@/constants/origenPublicacion';
import { colors } from '@/theme/colors';
import type { Postulacion } from '@/types/Postulacion';
import type { Publicacion } from '@/types/Publicacion';

interface PostulacionCardProps {
  postulacion: Postulacion;
  // Publicación a la que se postuló (opcional). Sin ella, la tarjeta usa el título
  // que informa el backend (`tituloPublicacion`) o muestra su identificador.
  publicacion?: Publicacion;
  /** Se ejecuta únicamente al tocar la imagen (o su marcador de posición). */
  onPressImagen?: () => void;
  /** Abre el detalle de la postulación al tocar los datos de la tarjeta. */
  onPressDetalle?: () => void;
}

function formatoPrecio(precio: number): string {
  return `$${String(precio).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} CLP`;
}

// Tarjeta superior de "Mi postulación": foto, título,
// ubicación, precio e insignia con el estado. Es solo lectura.
export const PostulacionCard: React.FC<PostulacionCardProps> = ({
  postulacion,
  publicacion,
  onPressImagen,
  onPressDetalle,
}) => {
  const estado = configPorEstadoPostulacion[postulacion.estado];

  return (
    <View style={styles.card}>
      <Pressable
        onPress={onPressImagen}
        disabled={!onPressImagen}
        accessibilityRole={onPressImagen ? 'button' : undefined}
        accessibilityLabel={onPressImagen ? `Ver publicación ${postulacion.tituloPublicacion ?? `#${postulacion.idPublicacion}`}` : undefined}
        style={({ pressed }) => [styles.imagenAccion, pressed && onPressImagen ? styles.imagenPresionada : null]}
      >
        {publicacion?.imagenPrincipalUrl ? (
          <Image
            source={{ uri: publicacion.imagenPrincipalUrl }}
            style={styles.imagen}
            resizeMode="cover"
          />
        ) : (
          <View style={[styles.imagen, styles.imagenVacia]}>
            <Ionicons name="image-outline" size={28} color={colors.primary} />
          </View>
        )}
      </Pressable>

      <Pressable
        onPress={onPressDetalle}
        disabled={!onPressDetalle}
        accessibilityRole={onPressDetalle ? 'button' : undefined}
        accessibilityLabel={onPressDetalle
          ? `Ver detalle de la postulación a ${postulacion.tituloPublicacion ?? `la publicación #${postulacion.idPublicacion}`}`
          : undefined}
        style={({ pressed }) => [styles.info, pressed && onPressDetalle ? styles.infoPresionada : null]}
      >
        {publicacion || postulacion.tituloPublicacion ? (
          <>
            <Text style={styles.titulo} numberOfLines={2}>
              {publicacion?.titulo ?? postulacion.tituloPublicacion}
            </Text>
            {publicacion ? (
              <Text style={styles.detalle} numberOfLines={2}>
                {publicacion.ubicacion} · {formatoPrecio(publicacion.precio)}
              </Text>
            ) : null}
          </>
        ) : (
          <Text style={styles.titulo} numberOfLines={2}>
            Publicación #{postulacion.idPublicacion}
          </Text>
        )}
        <View style={[styles.insignia, { backgroundColor: estado.fondo }]}>
          <Text style={[styles.insigniaTexto, { color: estado.color }]}>{estado.etiqueta}</Text>
        </View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 14,
  },
  imagenAccion: {
    borderRadius: 12,
  },
  imagenPresionada: {
    opacity: 0.75,
  },
  imagen: {
    width: 72,
    height: 72,
    borderRadius: 12,
  },
  imagenVacia: {
    backgroundColor: paletaPublicacion.fondoSuave,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: {
    flex: 1,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  infoPresionada: {
    opacity: 0.75,
  },
  titulo: {
    fontSize: 17,
    fontWeight: '700',
    color: paletaPublicacion.textoPrincipal,
  },
  detalle: {
    fontSize: 14,
    color: paletaPublicacion.textoSecundario,
    marginTop: 4,
  },
  insignia: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    marginTop: 10,
  },
  insigniaTexto: {
    fontSize: 12,
    fontWeight: '700',
  },
});
