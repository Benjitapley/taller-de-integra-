import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function Compartida() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Publicación compartida fuera del alcance"
      mensaje="Este tipo de publicación está excluido del candidato móvil actual."
    />
  );
}
