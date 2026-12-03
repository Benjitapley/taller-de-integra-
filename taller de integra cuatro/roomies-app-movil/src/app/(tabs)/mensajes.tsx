import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function Mensajes() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Chat aún no disponible"
      mensaje="Las conversaciones de demostración se retiraron. El chat volverá al recorrido cuando esté conectado al servicio real."
    />
  );
}
