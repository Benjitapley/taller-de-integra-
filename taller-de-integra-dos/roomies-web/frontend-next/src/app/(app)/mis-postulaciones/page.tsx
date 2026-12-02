import PageHeader from "@/components/layout/PageHeader";
import Applications from "@/features/publicaciones/Applications";
export default function MyApplications() {
  return <main><PageHeader title="Mis postulaciones" description="Consulta tus solicitudes individuales a publicaciones de arrendadores." /><p>Cada postulación mantiene su propio estado. Si aceptan una, las demás siguen visibles aquí con su estado actualizado.</p><Applications /></main>;
}
