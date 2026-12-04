import {
  createContext,
  useContext,
  useCallback,
  useState,
  type ReactNode,
} from "react";
import { useFocusEffect, router } from "expo-router";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
  StyleSheet,
} from "react-native";
import { CustomButton } from "@/components/CustomButton";
import { SinAcceso, type Caso } from "@/services/adminService";

export const Acceso = createContext({ usuario: "", denegar: () => {} });
export const etiquetas: Record<string, string> = {
  En_Revision: "En revisión",
  Publicacion: "Publicación",
  antiguos: "Más antiguos primero",
  recientes: "Más recientes primero",
};
export const etiqueta = (s: string) => etiquetas[s] ?? s;
export const fecha = (s: string) => new Date(s).toLocaleString("es-CL");
export const precio = (n: number | null) =>
  n == null ? "Sin precio" : n.toLocaleString("es-CL") + " CLP";
export const estilos = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: "#F6F6FC" },
  pagina: {
    alignSelf: "center",
    width: "100%",
    maxWidth: 790,
    gap: 14,
    padding: 16,
    paddingBottom: 48,
  },
  tarjeta: {
    backgroundColor: "white",
    borderColor: "#E2E1F4",
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  titulo: { fontSize: 19, fontWeight: "700", color: "#212046" },
  texto: { color: "#454667", fontSize: 15, lineHeight: 22 },
  fila: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  numero: { fontSize: 26, fontWeight: "700", color: "#4338CA" },
  campo: {
    borderWidth: 1,
    borderColor: "#C7C8DD",
    borderRadius: 12,
    padding: 12,
    fontSize: 16,
    color: "#212046",
    backgroundColor: "white",
    minHeight: 48,
  },
  enlace: { color: "#4338CA", fontWeight: "700" },
  aviso: {
    color: "#923A12",
    backgroundColor: "#FFF4D7",
    padding: 12,
    borderRadius: 12,
  },
});
export function Pagina({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      style={estilos.fondo}
      contentContainerStyle={estilos.pagina}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {children}
    </ScrollView>
  );
}
export function Titulo({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" style={estilos.titulo}>
      {children}
    </Text>
  );
}
export function Info({ children }: { children: ReactNode }) {
  return <Text style={estilos.texto}>{children}</Text>;
}
export function Boton({
  titulo,
  accion,
  inactivo,
  principal,
}: {
  titulo: string;
  accion: () => void;
  inactivo?: boolean;
  principal?: boolean;
}) {
  return (
    <CustomButton
      titulo={titulo}
      variante={principal ? "solido" : "contorno"}
      onPress={accion}
      deshabilitado={inactivo}
    />
  );
}
export function Consulta<T>({
  leer,
  children,
}: {
  leer: (usuario: string) => Promise<T>;
  children: (dato: T, actualizar: () => void) => ReactNode;
}) {
  const { usuario, denegar } = useContext(Acceso);
  const [version, setVersion] = useState(0);
  const [resultado, setResultado] = useState<
    ({ dato: T } | { error: string }) & { version: number }
  >();
  useFocusEffect(
    useCallback(() => {
      let activo = true;
      setResultado(undefined);
      leer(usuario)
        .then((dato) => {
          if (activo) setResultado({ dato, version });
        })
        .catch((e) => {
          if (!activo) return;
          if (e instanceof SinAcceso) denegar();
          else
            setResultado({
              version,
              error:
                e instanceof Error
                  ? e.message
                  : "No se pudo consultar el servicio.",
            });
        });
      return () => {
        activo = false;
        setResultado(undefined);
      };
    }, [usuario, denegar, leer, version]),
  );
  function actualizar() {
    setResultado(undefined);
    setVersion((v) => v + 1);
  }
  if (!resultado || resultado.version !== version)
    return <ActivityIndicator accessibilityLabel="Cargando" color="#4338CA" />;
  if ("error" in resultado)
    return (
      <View style={estilos.tarjeta}>
        <Text accessibilityRole="alert" style={estilos.aviso}>
          {resultado.error}
        </Text>
        <Boton titulo="Reintentar" accion={actualizar} />
      </View>
    );
  return <>{children(resultado.dato, actualizar)}</>;
}
const colores = {
  Pendiente: ["#FFF1C5", "#804900"],
  En_Revision: ["#EAE6FF", "#4338CA"],
  Resuelto: ["#D9F6ED", "#006048"],
  Descartado: ["#E8ECF2", "#46536A"],
};
export function Ficha({ r }: { r: Caso }) {
  const [backgroundColor, color] = colores[r.estado];
  return (
    <>
      <View style={estilos.fila}>
        <Text style={estilos.enlace}>
          #{r.id_reporte} · {etiqueta(r.tipo)}
        </Text>
        <Text
          style={{
            color,
            backgroundColor,
            padding: 7,
            borderRadius: 10,
            fontWeight: "600",
          }}
        >
          {etiqueta(r.estado)}
        </Text>
      </View>
      <Titulo>
        {r.nombre_objetivo ||
          etiqueta(r.tipo) +
            " #" +
            (r.id_publicacion_reportada ?? r.id_usuario_reportado)}
      </Titulo>
      <Info>{r.categoria}</Info>
      <Info>
        {r.nombre_denunciante || "Usuario #" + r.id_denunciante} ·{" "}
        {fecha(r.fecha)}
      </Info>
    </>
  );
}
export function Lista({ items }: { items: Caso[] }) {
  return items.length ? (
    items.map((r) => (
      <Pressable
        key={r.id_reporte}
        accessibilityRole="button"
        style={estilos.tarjeta}
        onPress={() =>
          router.push({ pathname: "/admin/[id]", params: { id: r.id_reporte } })
        }
      >
        <Ficha r={r} />
        <Text style={estilos.enlace}>Revisar →</Text>
      </Pressable>
    ))
  ) : (
    <Info>No hay reportes en esta selección.</Info>
  );
}
