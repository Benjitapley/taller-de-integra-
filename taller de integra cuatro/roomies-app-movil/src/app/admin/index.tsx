import { router } from "expo-router";
import { Text, View } from "react-native";
import { resumen, actividad } from "@/services/adminService";
import {
  Pagina,
  Titulo,
  Info,
  Consulta,
  Lista,
  Boton,
  estilos,
} from "@/components/admin/Panel";

function Totales({ valores }: { valores: Record<string, number> }) {
  return (
    <View style={estilos.fila}>
      {Object.entries(valores).map(([k, v]) => (
        <View key={k} style={[estilos.tarjeta, { flexGrow: 1, padding: 11 }]}>
          <Text style={estilos.numero}>{v}</Text>
          <Info>{k}</Info>
        </View>
      ))}
    </View>
  );
}
export default function Panel() {
  return (
    <Pagina>
      <Titulo>Reportes de la comunidad</Titulo>
      <Boton
        principal
        titulo="Revisar reportes"
        accion={() => router.push("/admin/bandeja")}
      />
      <Consulta leer={resumen}>
        {({ estados: e, pendientes_antiguos }, actualizar) => (
          <>
            <Totales
              valores={{
                Pendientes: e.Pendiente,
                "En revisión": e.En_Revision,
                Cerrados: e.Resuelto + e.Descartado,
              }}
            />
            <Info>
              Resueltos · {e.Resuelto} Descartados · {e.Descartado}
            </Info>
            <Titulo>Pendientes más antiguos</Titulo>
            <Lista items={pendientes_antiguos} />
            <Boton titulo="Actualizar reportes" accion={actualizar} />
          </>
        )}
      </Consulta>
      <Titulo>Actividad de la plataforma</Titulo>
      <Consulta leer={actividad}>
        {(a, actualizar) => (
          <>
            <Totales
              valores={{
                Usuarios: a.usuarios,
                Publicaciones: a.publicaciones,
                Conexiones: a.conexiones,
              }}
            />
            <Boton titulo="Actualizar actividad" accion={actualizar} />
          </>
        )}
      </Consulta>
      <Boton
        titulo="Consultar publicaciones"
        accion={() => router.push("/admin/publicaciones")}
      />
    </Pagina>
  );
}
