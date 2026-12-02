import type { Report } from "../reportes/contracts";

export const statusLabels = { Pendiente: "Pendiente", En_Revision: "En revisión", Resuelto: "Resuelto", Descartado: "Descartado" };
export const typeLabels = { Usuario: "Persona", Publicacion: "Publicación" };
export const transitions: Record<Report["estado"], Report["estado"][]> = {
  Pendiente: ["En_Revision", "Descartado"],
  En_Revision: ["Resuelto", "Descartado"],
  Resuelto: [],
  Descartado: [],
};

export type AdminReport = Report & { id_denunciante: number; nombre_denunciante?: string; nombre_objetivo?: string };
export type ReviewEntry = {
  id_actuacion: number;
  nombre_administrador?: string;
  id_administrador: number;
  estado_anterior: Report["estado"];
  estado_nuevo: Report["estado"];
  nota_interna: string | null;
  fecha: string;
};
export type AdminReportDetail = AdminReport & { historial: ReviewEntry[]; contexto?: ReportContext };
export type AdminReportPage = { items: AdminReport[]; siguiente_cursor: string | null };

export function reportTarget(report: Report & { nombre_objetivo?: string }) {
  if (report.nombre_objetivo) return report.nombre_objetivo;
  return `${typeLabels[report.tipo]} #${report.id_usuario_reportado ?? report.id_publicacion_reportada}`;
}

const dateFormat = new Intl.DateTimeFormat("es-CL", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santiago" });
export function reportDate(date: string) {
  return dateFormat.format(new Date(date));
}

export type ModerationEntry = { id_actuacion: number; id_administrador: number; nombre_administrador?: string; id_reporte: number | null; oculta_anterior: boolean; oculta_nueva: boolean; motivo: string; fecha: string };
export type PublicationContext = { id_publicacion: number; titulo: string; descripcion: string; id_propietario: number; nombre_propietario?: string; precio: number; ubicacion: string; estado: string; oculta: boolean; historial: ModerationEntry[] };
export type ReportContext = { disponible: boolean; publicacion?: PublicationContext; persona?: { id_usuario_PK: number; nombre: string; ciudad?: string; ocupacion?: string; sobre_mi?: string } };
export type ReportSummary = { estados: Record<Report["estado"], number>; pendientes_antiguos: AdminReport[] };
