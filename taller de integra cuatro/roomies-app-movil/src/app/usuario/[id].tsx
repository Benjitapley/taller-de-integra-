import { EstadoAlcanceNoDisponible } from "@/components/EstadoAlcanceNoDisponible";

export default function PerfilPublicoFueraDeAlcance() {
  return (
    <EstadoAlcanceNoDisponible
      titulo="Búsqueda de personas fuera del alcance"
      mensaje="La búsqueda de personas SCRUM-55 se conserva en el código, pero no forma parte de este recorrido móvil."
    />
  );
}
