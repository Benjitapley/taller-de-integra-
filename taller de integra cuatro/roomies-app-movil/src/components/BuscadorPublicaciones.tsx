import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import BarraBusqueda from "@/components/BarraBusqueda";
import FiltrosModal, { type FiltrosSeleccionados } from "@/components/FiltrosModal";
import { PublicacionCard } from "@/components/Publicacion_Card";
import type { Publicacion } from "@/types/Publicacion";
import EstadoVacio from './EstadoVacio';





type Props = {
  publicaciones: readonly Publicacion[];
  busqueda: string;
  onCambiarBusqueda: (texto: string) => void;
  filtros: FiltrosSeleccionados;
  onAplicarFiltros: (filtros: FiltrosSeleccionados) => void;
  onAbrirPublicacion?: (publicacion: Publicacion) => void;
};


export default function BuscadorPublicaciones({
  publicaciones,
  busqueda,
  onCambiarBusqueda,
  filtros,
  onAplicarFiltros,
  onAbrirPublicacion,
}: Props) {
  const [filtrosVisibles, setFiltrosVisibles] = useState(false);


  const hayFiltrosActivos =
    filtros.personas.length > 0 ||
    filtros.precioMaximo !== "";

  return (
    <View style={styles.contenedor}>
      <BarraBusqueda
        valor={busqueda}
        onCambiarValor={onCambiarBusqueda}
        onPresionarFiltros={() => setFiltrosVisibles(true)}
        placeholder="Buscar arriendos..."
      />

      {(busqueda !== "" || hayFiltrosActivos) && (
        <View style={styles.resumenBusqueda}>
          <Text style={styles.resumenTexto}>
            {publicaciones.length} publicaciones en esta página
          </Text>
        </View>
      )}

      <View style={styles.encabezadoListado}>
        <Text style={styles.tituloListado}>Publicaciones disponibles</Text>
        <Text style={styles.cantidadListado}>
          {publicaciones.length}
        </Text>
      </View>

      {publicaciones.length > 0 ? (
        <View style={styles.lista}>
          {publicaciones.map((publicacion) => (
            <PublicacionCard
              key={publicacion.idPublicacion}
              publicacion={publicacion}
              onPress={onAbrirPublicacion ? () => onAbrirPublicacion(publicacion) : undefined}
            />
          ))}
        </View>
      ) : (
        <EstadoVacio
            titulo="No encontramos publicaciones"
            mensaje="Prueba cambiando la búsqueda o flexibiliza el precio máximo en los filtros."
            icono="home-outline"
        />
      )}

      <FiltrosModal
        visible={filtrosVisibles}
        valores={filtros}
        onCerrar={() => setFiltrosVisibles(false)}
        onAplicar={(nuevosFiltros) => {
          onAplicarFiltros(nuevosFiltros);
          setFiltrosVisibles(false);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    gap: 12,
  },
  resumenBusqueda: {
    backgroundColor: "#EEF2FF",
    borderRadius: 10,
    padding: 10,
  },
  resumenTexto: {
    fontSize: 12,
    color: "#4F46E5",
  },
  encabezadoListado: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  tituloListado: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  cantidadListado: {
    minWidth: 24,
    textAlign: "center",
    backgroundColor: "#EEF2FF",
    color: "#4F46E5",
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 12,
    fontWeight: "700",
  },
  lista: {
    gap: 12,
  },
  sinResultados: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    padding: 20,
    alignItems: "center",
  },
  sinResultadosTitulo: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111827",
  },
  sinResultadosTexto: {
    marginTop: 4,
    fontSize: 12,
    color: "#6B7280",
    textAlign: "center",
  },
});
