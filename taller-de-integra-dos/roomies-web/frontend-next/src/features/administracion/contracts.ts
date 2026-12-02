export type AdministrationMessage = { id_mensaje: number; id_reporte: number; resultado: "Resuelto" | "Descartado"; texto: string; fecha: string; leido: boolean };
export type AdministrationPage = { items: AdministrationMessage[]; siguiente_cursor: string | null; no_leidos: number };
