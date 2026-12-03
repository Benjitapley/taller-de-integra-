import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function ListaChats() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Conversaciones fuera del recorrido actual"
      mensaje="Los chats exploratorios de demostración no forman parte del candidato móvil."
    />
  );
}
