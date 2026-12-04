import { Stack } from "expo-router";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { CustomButton } from "@/components/CustomButton";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { esAdministrador } from "@/utils/esAdministrador";
import { iniciarCicloSesionSupabase } from "@/lib/supabase";
import { ConvivenciaAccesoProvider } from "@/components/convivencia/ConvivenciaAccesoProvider";
import { ConvivenciaDemoProvider } from "@/components/convivencia/ConvivenciaDemoProvider";

export default function RootLayout() {
  useEffect(() => iniciarCicloSesionSupabase(), []);

  return (
    <AuthProvider>
      <ConvivenciaAccesoProvider>
        <ConvivenciaDemoProvider>
          <NavegacionPrincipal />
        </ConvivenciaDemoProvider>
      </ConvivenciaAccesoProvider>
    </AuthProvider>
  );
}

function NavegacionPrincipal() {
  const { usuarioActual, estaAutenticado, restaurandoSesion, errorRestauracion, reintentarRestauracion } = useAuth();

  // No montar pantallas ni ejecutar redirecciones hasta resolver la sesión inicial.
  // También mantiene el enlace original de /auth/callback disponible para A04.
  if (restaurandoSesion || errorRestauracion) {
    return (
      <View style={styles.pantallaCarga}>
        <View style={styles.contenidoCarga} accessibilityLiveRegion="polite">
          {restaurandoSesion ? <ActivityIndicator size="large" color="#4B3FCA" /> : null}
          <Text accessibilityRole={errorRestauracion ? "alert" : undefined} style={styles.mensajeCarga}>
            {errorRestauracion ?? "Recuperando tu sesión…"}
          </Text>
          {errorRestauracion ? (
            <CustomButton titulo="Reintentar" onPress={reintentarRestauracion} />
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="publicacion/[id]/index" />
      <Stack.Protected guard={!estaAutenticado}>
        <Stack.Screen name="login" />
        <Stack.Screen name="registro" />
      </Stack.Protected>
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="auth/recuperar" />
      <Stack.Protected guard={!estaAutenticado}>
        <Stack.Screen name="auth/verificar" />
      </Stack.Protected>
      <Stack.Protected guard={estaAutenticado}>
        <Stack.Screen name="notificaciones" options={{headerShown:true,title:"Notificaciones",headerTintColor:"#4F46E5"}} />
        <Stack.Screen name="conexiones" options={{headerShown:true,title:"Mis conexiones",headerTintColor:"#4F46E5"}} />
        <Stack.Screen name="personas" options={{headerShown:true,title:"Personas",headerTintColor:"#4F46E5"}} />
        <Stack.Screen name="mis-publicaciones" />
        <Stack.Screen name="postulantes/[id]" />
        <Stack.Screen name="arriendos/[id]" />
        <Stack.Screen name="convivencia/formulario" />
        <Stack.Protected guard={esAdministrador(usuarioActual?.identidad)}>
          <Stack.Screen name="admin" />
        </Stack.Protected>
        <Stack.Screen name="reportes/index" />
        <Stack.Screen name="reportes/crear" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="postulaciones/index" />
        <Stack.Screen name="usuario/[id]" />
        <Stack.Screen name="publicacion/crear/compartida" />
        <Stack.Screen
          name="convivencia/tareas"
          options={{
            headerShown: true,
            title: "Tareas de convivencia",
            headerTintColor: "#4F46E5",
          }}
        />
        <Stack.Screen name="arriendo/index" options={{ headerShown: true, title: "Arriendo", headerTintColor: "#4F46E5" }} />
        <Stack.Screen name="arriendo/chat" options={{ headerShown: false }} />
        <Stack.Screen name="chats/index" options={{ headerShown: true, title: "Chats", headerTintColor: "#4F46E5" }} />
        <Stack.Screen name="chats/[id]" options={{ headerShown: true, title: "Chat", headerTintColor: "#4F46E5" }} />
        <Stack.Screen name="publicaciones/index" options={{ headerShown: true, title: "Mis publicaciones", headerTintColor: "#4F46E5" }} />
        <Stack.Screen name="publicaciones/[id]/index" options={{ headerShown: true, title: "Mi publicación", headerTintColor: "#4F46E5" }} />
        <Stack.Screen name="publicaciones/[id]/editar" options={{ headerShown: true, title: "Editar publicación", headerTintColor: "#4F46E5" }} />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  pantallaCarga: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#F8F7FF",
    padding: 28,
  },
  contenidoCarga: { width: "100%", maxWidth: 440, gap: 20, alignItems: "center" },
  mensajeCarga: { color: "#374151", fontSize: 16, lineHeight: 24, textAlign: "center" },
});
