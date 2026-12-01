import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function ChatFueraDeAlcance() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Esta conversación no está disponible"
      mensaje="Los datos de chats de demostración se retiraron del recorrido actual."
    />
  );
}
