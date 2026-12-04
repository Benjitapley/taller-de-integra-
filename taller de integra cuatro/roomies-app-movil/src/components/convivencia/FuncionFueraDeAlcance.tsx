import { router } from "expo-router";
import MensajeArriendo from "@/components/convivencia/MensajeArriendo";

// M4S3-D04 - pantalla de las funciones que NO forman parte de esta entrega (chats exploratorios y de
// postulacion, recordatorios, documentos). Si alguien llega por una ruta directa, no ve datos de
// demostracion: solo este aviso. Con EXPO_PUBLIC_CONVIVENCIA_DEMO=1 las rutas siguen mostrando la demo.
export default function FuncionFueraDeAlcance({ nombre }: { nombre: string }) {
  return (
    <MensajeArriendo
      icono="construct-outline"
      titulo="Esta función aún no está disponible"
      texto={`${nombre} no forma parte de esta versión de Roomies.`}
      accion={{
        etiqueta: "Volver",
        onPress: () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/mensajes")),
      }}
    />
  );
}
