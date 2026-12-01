import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function MiArriendo() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Mi arriendo aún no está disponible"
      mensaje="La vista con información real de integrantes y convivencia todavía no está integrada. No mostraremos datos de prueba como si fueran reales."
    />
  );
}
