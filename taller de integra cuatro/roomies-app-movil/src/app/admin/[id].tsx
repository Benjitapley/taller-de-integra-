import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useContext, useRef, useState } from "react";
import { Text, View, TextInput } from "react-native";
import {
  Acceso,
  Pagina,
  Titulo,
  Info,
  Consulta,
  Ficha,
  Boton,
  estilos,
  precio,
  etiqueta,
  fecha,
} from "@/components/admin/Panel";
import {
  consultar,
  decidir,
  moderar,
  cambios,
  SinAcceso,
  type Detalle,
} from "@/services/adminService";
import { type EstadoReporte } from "@/services/reportesService";
import { generarClave } from "@/utils/claveIdempotencia";

export default function Reporte() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? (
    <Revision key={id} id={Number(id)} />
  ) : (
    <Pagina>
      <Info>Número de reporte inválido.</Info>
    </Pagina>
  );
}
function Revision({ id }: { id: number }) {
  const { usuario, denegar } = useContext(Acceso);
  const leer = useCallback((u: string) => consultar(u, id), [id]);
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [revision, refrescar] = useState(0);
  const ocupado = useRef(false);
  const intento = useRef({ firma: "", clave: "" });
  async function guardar(d: Detalle, nuevo?: EstadoReporte) {
    if (ocupado.current) return;
    ocupado.current = true;
    setGuardando(true);
    setMensaje("");
    try {
      if (nuevo) {
        await decidir(usuario, d, nuevo, nota);
        setNota("");
      } else {
        const p = d.contexto?.publicacion;
        const firma = JSON.stringify([
          p?.id_publicacion,
          p?.oculta,
          motivo.trim(),
        ]);
        if (intento.current.firma !== firma)
          intento.current = { firma, clave: generarClave() };
        await moderar(usuario, d, motivo, intento.current.clave);
        intento.current = { firma: "", clave: "" };
        setMotivo("");
      }
      setMensaje("Cambio registrado.");
    } catch (e) {
      if (e instanceof SinAcceso) denegar();
      else
        setMensaje(
          (e instanceof Error ? e.message : "") +
            " No se confirmó el cambio. Comprueba el estado y el historial antes de repetirlo.",
        );
    } finally {
      ocupado.current = false;
      refrescar((v) => v + 1);
      setGuardando(false);
    }
  }
  return (
    <Pagina>
      {!!mensaje && (
        <Text accessibilityRole="alert" style={estilos.aviso}>
          {mensaje}
        </Text>
      )}
      {guardando ? (
        <Info>Guardando el cambio…</Info>
      ) : (
        <Consulta key={revision} leer={leer}>
          {(d, actualizar) => (
            <>
              <View style={estilos.tarjeta}>
                <Ficha r={d} />
                <Titulo>Motivo del reporte</Titulo>
                <Info>{d.descripcion}</Info>
              </View>
              <Contexto d={d} />
              <Boton
                titulo="Actualizar estado e historial"
                accion={actualizar}
              />
              <Historial d={d} />
              {d.contexto?.disponible && d.contexto.publicacion && (
                <View style={estilos.tarjeta}>
                  <Titulo>Visibilidad de la publicación</Titulo>
                  <Info>
                    Ocultarla la retira de las búsquedas y del detalle público.
                    Se conservan el arriendo y las conversaciones.
                  </Info>
                  <Campo
                    titulo="Motivo de la medida"
                    valor={motivo}
                    cambiar={setMotivo}
                  />
                  <Confirmar
                    titulo={
                      (d.contexto.publicacion.oculta
                        ? "Restaurar"
                        : "Ocultar") +
                      " publicación #" +
                      d.id_publicacion_reportada
                    }
                    inactivo={!motivo.trim()}
                    accion={() => guardar(d)}
                  />
                </View>
              )}
              {cambios[d.estado].length > 0 ? (
                <View style={estilos.tarjeta}>
                  <Titulo>Decisión sobre el reporte</Titulo>
                  <Info>
                    La decisión no cambia la visibilidad del aviso. Para cerrar
                    el caso debes explicar el motivo. El cierre es definitivo.
                  </Info>
                  <Campo
                    titulo="Nota privada del equipo"
                    valor={nota}
                    cambiar={setNota}
                  />
                  {cambios[d.estado].map((n) => (
                    <Confirmar
                      key={n}
                      titulo={
                        n === "En_Revision"
                          ? "Pasar a revisión"
                          : n === "Resuelto"
                            ? "Resolver reporte"
                            : "Descartar reporte"
                      }
                      inactivo={n !== "En_Revision" && !nota.trim()}
                      accion={() => guardar(d, n)}
                    />
                  ))}
                </View>
              ) : (
                <Info>Reporte cerrado.</Info>
              )}
            </>
          )}
        </Consulta>
      )}
    </Pagina>
  );
}
function Campo({
  titulo,
  valor,
  cambiar,
}: {
  titulo: string;
  valor: string;
  cambiar: (s: string) => void;
}) {
  return (
    <>
      <Info>{titulo}</Info>
      <TextInput
        accessibilityLabel={titulo}
        multiline
        maxLength={1000}
        value={valor}
        onChangeText={cambiar}
        style={[estilos.campo, { minHeight: 84, textAlignVertical: "top" }]}
      />
    </>
  );
}
function Confirmar({
  titulo,
  inactivo,
  accion,
}: {
  titulo: string;
  inactivo: boolean;
  accion: () => void;
}) {
  const [abierto, set] = useState(false);
  return abierto ? (
    <View style={estilos.tarjeta}>
      <Titulo>¿{titulo}?</Titulo>
      <Boton principal titulo="Confirmar" inactivo={inactivo} accion={accion} />
      <Boton titulo="Cancelar" accion={() => set(false)} />
    </View>
  ) : (
    <Boton titulo={titulo} inactivo={inactivo} accion={() => set(true)} />
  );
}
function Contexto({ d }: { d: Detalle }) {
  const c = d.contexto;
  if (!c?.disponible)
    return (
      <Info>
        Antecedentes no disponibles. Actualiza el detalle para volver a
        consultarlos.
      </Info>
    );
  const p = c.publicacion;
  const u = c.persona;
  return (
    <View style={estilos.tarjeta}>
      <Titulo>Antecedentes actuales</Titulo>
      {p && (
        <>
          <Titulo>{p.titulo}</Titulo>
          <Info>
            {p.nombre_propietario || "Usuario #" + p.id_propietario} ·{" "}
            {p.ubicacion} · {precio(p.precio)}
          </Info>
          <Info>
            {p.estado} ·{" "}
            {p.oculta
              ? "Oculta por moderación"
              : "Sin restricción de moderación"}
          </Info>
          <Info>{p.descripcion}</Info>
          {!p.oculta && (
            <Boton
              titulo="Abrir publicación"
              accion={() =>
                router.push({
                  pathname: "/publicacion/[id]",
                  params: { id: p.id_publicacion, origen: "catalogo" },
                })
              }
            />
          )}
        </>
      )}
      {u && (
        <>
          <Titulo>{u.nombre}</Titulo>
          <Info>
            {[u.ciudad, u.ocupacion, u.sobre_mi].filter(Boolean).join(" · ")}
          </Info>
        </>
      )}
    </View>
  );
}
function Historial({ d }: { d: Detalle }) {
  const medidas = d.contexto?.disponible
    ? d.contexto.publicacion?.historial
    : undefined;
  return (
    <View style={estilos.tarjeta}>
      <Titulo>Historial del reporte</Titulo>
      {!d.historial.length && <Info>Sin decisiones registradas.</Info>}
      {d.historial.map((a) => (
        <Info key={a.id_actuacion}>
          {etiqueta(a.estado_anterior)} → {etiqueta(a.estado_nuevo)} ·{" "}
          {a.nombre_administrador || "Admin #" + a.id_administrador} ·{" "}
          {fecha(a.fecha)}
          {"\n"}
          {a.nota_interna}
        </Info>
      ))}
      {!!medidas?.length && <Titulo>Medidas sobre la publicación</Titulo>}
      {medidas?.map((a) => (
        <Info key={a.id_actuacion}>
          {a.oculta_nueva ? "Ocultada" : "Restaurada"}
          {a.id_reporte ? " · Reporte #" + a.id_reporte : ""} ·{" "}
          {a.nombre_administrador || "Admin #" + a.id_administrador} ·{" "}
          {fecha(a.fecha)}
          {"\n"}
          {a.motivo}
        </Info>
      ))}
    </View>
  );
}
