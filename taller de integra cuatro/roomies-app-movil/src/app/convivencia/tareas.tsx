import PantallaTareasArriendo from "@/components/tareas/PantallaTareasArriendo";
import TareasDemo from "@/components/convivencia/TareasDemo";
import { CONVIVENCIA_DEMO_ACTIVA } from "@/config/modoDemo";

// M4S3-D03: igual que /arriendo, la ruta muestra las tareas reales; la demostracion solo con
// EXPO_PUBLIC_CONVIVENCIA_DEMO=1.
export default function RutaTareasConvivencia() {
  return CONVIVENCIA_DEMO_ACTIVA ? <TareasDemo /> : <PantallaTareasArriendo />;
}
