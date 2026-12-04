import { router } from "expo-router";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { ReactNode } from "react";
import AuthBranding from "@/components/AuthBranding";
import { CustomButton } from "@/components/CustomButton";

export function PantallaCorreo({
  titulo,
  children,
  ocupado = false,
}: {
  titulo: string;
  children: ReactNode;
  ocupado?: boolean;
}) {
  return (
    <KeyboardAvoidingView
      style={styles.fondo}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.contenido}>
          <AuthBranding />
          <Text accessibilityRole="header" style={styles.titulo}>
            {titulo}
          </Text>
          {children}
          <CustomButton
            titulo="Volver al inicio de sesión"
            variante="contorno"
            deshabilitado={ocupado}
            onPress={() => router.replace("/login")}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
export const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: "#F8F7FF" },
  scroll: { flexGrow: 1, justifyContent: "center", padding: 24 },
  contenido: { width: "100%", maxWidth: 520, alignSelf: "center", gap: 16 },
  titulo: {
    color: "#4B3FCA",
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
  },
  texto: { color: "#454667", fontSize: 16, lineHeight: 24 },
  error: { color: "#B42318", fontSize: 15, lineHeight: 22 },
  aviso: { color: "#14634E", fontSize: 15, lineHeight: 22 },
});
