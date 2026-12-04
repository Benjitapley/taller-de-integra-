import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import BarraBusqueda from "@/components/BarraBusqueda";
import { CustomButton } from "@/components/CustomButton";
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
  busquedaIniciada: boolean;
  cargando: boolean;
  errorCarga: boolean;
  mostrarControlesBusqueda?: boolean;
  onBuscar?: () => void;
  onAbrirPublicacion?: (publicacion: Publicacion) => void;
};


export default function BuscadorPublicaciones({
  publicaciones,
  busqueda,
  onCambiarBusqueda,
  filtros,
  onAplicarFiltros,
  busquedaIniciada,
  cargando,
  errorCarga,
  mostrarControlesBusqueda = true,
  onBuscar,
  onAbrirPublicacion,
}: Props) {
  const [filtrosVisibles, setFiltrosVisibles] = useState(false);


  const hayFiltrosActivos =
    filtros.precioMinimo !== "" ||
    filtros.precioMaximo !== "" ||
    filtros.cuposDisponibles !== "" ||
    filtros.idComuna !== "" ||
    filtros.tipoVivienda !== "" ||
    filtros.mascota !== "";

  return (
    <View style={styles.contenedor}>
      {mostrarControlesBusqueda ? <BarraBusqueda
          valor={busqueda}
          onCambiarValor={onCambiarBusqueda}
          onPresionarFiltros={() => setFiltrosVisibles(true)}
          placeholder="Buscar arriendos..."
        /> : null}
      {mostrarControlesBusqueda && onBuscar ? (
        <CustomButton titulo="Buscar" onPress={onBuscar} cargando={cargando} />
      ) : null}

      {busquedaIniciada && (busqueda !== "" || hayFiltrosActivos) && (
        <View style={styles.resumenBusqueda}>
          <Text style={styles.resumenTexto}>
            {publicaciones.length} publicaciones cargadas
          </Text>
        </View>
      )}

      {busquedaIniciada ? <View style={styles.encabezadoListado}>
        <Text style={styles.tituloListado}>Publicaciones disponibles</Text>
        <Text style={styles.cantidadListado}>{publicaciones.length}</Text>
      </View> : null}

      {!busquedaIniciada ? (
        <EstadoVacio
          titulo="¿Qué arriendo buscas?"
          mensaje="Escribe una comuna o palabra clave, o aplica filtros. Aquí aparecerán los resultados que coincidan."
          icono="search-outline"
        />
      ) : publicaciones.length > 0 ? (
        <View style={styles.lista}>
          {publicaciones.map((publicacion) => (
            <PublicacionCard
              key={publicacion.idPublicacion}
              publicacion={publicacion}
              onPress={onAbrirPublicacion ? () => onAbrirPublicacion(publicacion) : undefined}
            />
          ))}
        </View>
      ) : cargando || errorCarga ? null : (
        <EstadoVacio
            titulo="No encontramos publicaciones"
            mensaje="Prueba con otra palabra, comuna o ajusta los filtros."
            icono="home-outline"
        />
      )}

      {mostrarControlesBusqueda && filtrosVisibles ? <FiltrosModal
        visible={filtrosVisibles}
        valores={filtros}
        onCerrar={() => setFiltrosVisibles(false)}
        onAplicar={(nuevosFiltros) => {
          onAplicarFiltros(nuevosFiltros);
          setFiltrosVisibles(false);
        }}
      /> : null}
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
