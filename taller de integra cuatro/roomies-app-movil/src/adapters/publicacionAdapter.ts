import type { Publicacion } from "@/types/Publicacion";


export interface PublicacionBackendAPI {
    id: number;
    title: string;
    description: string;
    location_address: string;
    monthly_price: number | string;
    available_spots: number;
    created_at: string;
}


// El contrato orientativo de B07 no entrega autor, origen, estado ni cupos
// totales. Conservamos su resumen sin inventar los datos de una Publicacion.
// Falta contrastarlo con el contrato publicado antes de conectarlo a la API.
export type ResumenPublicacionBackend = Pick<
    Publicacion,
    'idPublicacion' | 'titulo' | 'descripcion' | 'ubicacion' | 'precio' | 'cuposDisponibles'
>;

export const adaptarPublicacion = (data: PublicacionBackendAPI): ResumenPublicacionBackend => {
    return {
        idPublicacion: data.id,
        titulo: data.title,
        descripcion: data.description,
        ubicacion: data.location_address,
        precio: typeof data.monthly_price === 'string' ? parseFloat(data.monthly_price) : data.monthly_price,
        cuposDisponibles: data.available_spots,
    };
};

export const adaptarListaPublicaciones = (lista: PublicacionBackendAPI[]): ResumenPublicacionBackend[] => {
    return lista.map((item) => adaptarPublicacion(item));
}

function enteroDesde(valor: unknown, minimo: number): number | null {
    return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= minimo ? valor : null;
}

function urlImagen(valor: unknown): string | undefined {
    if (typeof valor !== "string" || !valor.trim()) return;
    try {
        const texto = valor.trim();
        const url = texto.startsWith("/") && !texto.startsWith("//")
            ? new URL(texto, process.env.EXPO_PUBLIC_API_URL)
            : new URL(texto);
        if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
            return url.href;
        }
    } catch {
        return;
    }
}

/** DTO de Listado/Applications que entrega el Gateway de Render. */
export function adaptarPublicacionCatalogo(datos: unknown): Publicacion | null {
    if (!datos || typeof datos !== "object") return null;
    const fila = datos as Record<string, unknown>;
    const id = enteroDesde(fila.id, 1);
    const cuposTotales = enteroDesde(fila.cupos_totales, 0);
    const cuposDisponibles = enteroDesde(fila.cupos_disponibles, 0);
    const { tipo, estado, titulo, descripcion, ubicacion, precio } = fila;
    if (id === null || cuposTotales === null ||
        (cuposDisponibles === null && fila.cupos_disponibles !== null) ||
        (tipo !== "Arrendador" && tipo !== "Compartida") ||
        (estado !== "Disponible" && estado !== "Activa" && estado !== "Cerrada") ||
        typeof titulo !== "string" || typeof descripcion !== "string" || typeof ubicacion !== "string" ||
        typeof precio !== "number" || !Number.isFinite(precio) || precio < 0) return null;

    return {
        idPublicacion: id, tipo, estado, titulo, descripcion, ubicacion, precio,
        cuposTotales, cuposDisponibles, imagenPrincipalUrl: urlImagen(fila.imagen),
    };
}
