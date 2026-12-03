import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function ChatArriendo() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Chat del arriendo aún no disponible"
      mensaje="El chat persistente no está integrado en este candidato móvil."
    />
  );
}
