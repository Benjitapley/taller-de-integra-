import { ScrollView, StyleSheet } from "react-native";
import { router } from "expo-router";
import AppHeader from "@/components/AppHeader";
import { CustomButton } from "@/components/CustomButton";

export default function Inicio() {
  return (
    <ScrollView
      style={styles.pantalla}
      contentContainerStyle={styles.contenedor}
      showsVerticalScrollIndicator={false}
    >
      <AppHeader />
      <CustomButton titulo="Explorar arriendos" onPress={() => router.push("/(tabs)/buscar")} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: "#F9FAFB",
  },
  contenedor: {
    padding: 16,
    gap: 12,
  },
});
