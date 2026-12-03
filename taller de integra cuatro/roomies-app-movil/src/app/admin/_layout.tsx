import { Stack, Redirect, router } from "expo-router";
import { useState, useCallback } from "react";
import { useAuth } from "@/hooks/useAuth";
import { esAdministrador } from "@/utils/esAdministrador";
import { Acceso, Pagina, Info, Boton } from "@/components/admin/Panel";

export default function Admin() {
  const user = useAuth().usuarioActual?.identidad;
  return user && esAdministrador(user) ? (
    <Privado key={user.id} usuario={user.id} />
  ) : (
    <Redirect href="/perfil" />
  );
}
function Privado({ usuario }: { usuario: string }) {
  const [bloqueado, set] = useState(false);
  const denegar = useCallback(() => set(true), []);
  if (bloqueado)
    return (
      <Pagina>
        <Info>
          No se pudo verificar tu acceso administrativo. Revisa tu sesión.
        </Info>
        <Boton
          titulo="Volver al perfil"
          accion={() => router.replace("/perfil")}
        />
      </Pagina>
    );
  return (
    <Acceso.Provider value={{ usuario, denegar }}>
      <Stack screenOptions={{ headerTintColor: "#4338CA" }}>
        <Stack.Screen
          name="index"
          options={{ title: "Panel administrativo" }}
        />
        <Stack.Screen
          name="bandeja"
          options={{ title: "Revisión de reportes" }}
        />
        <Stack.Screen name="[id]" options={{ title: "Detalle del reporte" }} />
        <Stack.Screen
          name="publicaciones"
          options={{ title: "Publicaciones" }}
        />
      </Stack>
    </Acceso.Provider>
  );
}
