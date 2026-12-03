import { useState, useCallback } from "react";
import { View } from "react-native";
import { publicaciones } from "@/services/adminService";
import {
  Pagina,
  Titulo,
  Info,
  Consulta,
  Boton,
  estilos,
  precio,
} from "@/components/admin/Panel";

export default function Publicaciones() {
  const [pagina, set] = useState(1);
  const leer = useCallback((u: string) => publicaciones(u, pagina), [pagina]);
  return (
    <Pagina key={pagina}>
      <Titulo>Página {pagina}</Titulo>
      {pagina > 1 && <Boton titulo="Anterior" accion={() => set(pagina - 1)} />}
      <Consulta leer={leer}>
        {({ items, hay_mas }, actualizar) => (
          <>
            <Boton titulo="Actualizar" accion={actualizar} />
            {!items.length && <Info>No hay publicaciones.</Info>}
            {items.map((p) => (
              <View key={p.id} style={estilos.tarjeta}>
                <Titulo>
                  #{p.id} · {p.titulo}
                </Titulo>
                <Info>
                  {p.ubicacion} · {precio(p.precio)}
                </Info>
                <Info>
                  {p.estado} · Cupos totales {p.cupos_totales ?? "sin informar"}
                </Info>
                <Info>
                  {p.oculta_por_moderacion === undefined
                    ? "Visibilidad sin informar"
                    : p.oculta_por_moderacion
                      ? "Oculta por moderación"
                      : "Sin restricción de moderación"}
                </Info>
              </View>
            ))}
            {hay_mas && (
              <Boton titulo="Siguiente página" accion={() => set(pagina + 1)} />
            )}
          </>
        )}
      </Consulta>
    </Pagina>
  );
}
