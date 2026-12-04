import { useState, useCallback } from "react";
import { View, TextInput } from "react-native";
import { inicial, bandeja } from "@/services/adminService";
import {
  CATEGORIAS_REPORTE,
  ESTADOS_REPORTE,
} from "@/services/reportesService";
import { SelectorPerfil } from "@/components/perfil/SelectorPerfil";
import {
  Pagina,
  Titulo,
  Info,
  Consulta,
  Lista,
  Boton,
  estilos,
  etiqueta,
} from "@/components/admin/Panel";

export default function Bandeja() {
  const [f, set] = useState(inicial);
  const [aplicados, aplicar] = useState(inicial);
  const [abierto, abrir] = useState(false);
  const [paginas, cambiar] = useState([""]);
  const leer = useCallback(
    (u: string) => bandeja(u, aplicados, paginas[paginas.length - 1]),
    [aplicados, paginas],
  );
  function filtrar(n: typeof f) {
    set(n);
    aplicar(n);
    cambiar([""]);
    abrir(false);
  }
  function selector(
    k: keyof typeof f,
    titulo: string,
    opciones: readonly string[],
  ) {
    return (
      <SelectorPerfil
        titulo={titulo}
        valor={f[k] || null}
        opciones={opciones.map((valor) => ({
          valor,
          etiqueta: etiqueta(valor),
        }))}
        deshabilitado={false}
        vacio={k === "orden" ? "Orden predeterminado" : "Todos"}
        elegir={(v) => set({ ...f, [k]: v ?? inicial[k] })}
      />
    );
  }
  return (
    <Pagina key={paginas.length}>
      <Info>Información confidencial del equipo administrador.</Info>
      <Boton
        titulo={abierto ? "Cerrar filtros" : "Buscar y filtrar"}
        accion={() => abrir(!abierto)}
      />
      {abierto && (
        <View style={estilos.tarjeta}>
          <TextInput
            accessibilityLabel="Buscar reportes"
            placeholder="Número, nombre, título o descripción"
            maxLength={200}
            style={estilos.campo}
            value={f.consulta}
            onChangeText={(consulta) => set({ ...f, consulta })}
          />
          {selector("estado", "Estado", ESTADOS_REPORTE)}
          {selector("tipo", "Tipo", ["Usuario", "Publicacion"])}
          {selector("categoria", "Categoría", [
            "Contenido incorrecto",
            ...CATEGORIAS_REPORTE,
          ])}
          {selector("orden", "Orden", ["antiguos", "recientes"])}
          <Boton principal titulo="Aplicar filtros" accion={() => filtrar(f)} />
          <Boton titulo="Restablecer" accion={() => filtrar(inicial)} />
        </View>
      )}
      <Titulo>Página {paginas.length}</Titulo>
      <Info>
        {[
          aplicados.consulta,
          etiqueta(aplicados.estado),
          etiqueta(aplicados.tipo),
          aplicados.categoria,
          etiqueta(aplicados.orden),
        ]
          .filter(Boolean)
          .join(" · ")}
      </Info>
      {paginas.length > 1 && (
        <Boton titulo="Anterior" accion={() => cambiar(paginas.slice(0, -1))} />
      )}
      <Boton titulo="Actualizar bandeja" accion={() => cambiar([""])} />
      <Consulta leer={leer}>
        {({ items, siguiente_cursor: c }) => (
          <>
            <Lista items={items} />
            {c &&
              (paginas.includes(c) ? (
                <Info>Actualiza la bandeja para continuar.</Info>
              ) : (
                <Boton
                  titulo="Siguiente página"
                  accion={() => cambiar([...paginas, c])}
                />
              ))}
          </>
        )}
      </Consulta>
    </Pagina>
  );
}
