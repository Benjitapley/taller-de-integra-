export type PublicationImage = { id_imagen: number; url: string; orden?: number };
export type PublicationPlace = { id: number; nombre: string };
export type Publication = {
  oculta_por_moderacion?: boolean;
  region?: PublicationPlace | null; comuna?: PublicationPlace | null;
  autor?: { id_usuario: number; nombre: string; foto: string | null } | null;
  fecha_publicacion?: string | null; reglas_arrendador?: string[];
  id_publicacion: number; id_arriendo?: number | null; titulo: string; precio: number; ubicacion: string;
  tipo: string | null; tipo_vivienda: string | null; categoria: string | null;
  cupos_totales: number | null; cupos_disponibles: number | null;
  imagenes: PublicationImage[]; descripcion: string | null; mascota: string | null; estado: string | null;
};
export type PublicationPage = { items: Publication[]; siguiente_cursor: string | null };

export function publicImageURL(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (/^\/imagenes\/[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp)$/i.test(value)) return value;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
}

export function publicationPage(value: unknown): PublicationPage {
  if (!value || typeof value !== "object" || !("items" in value) || !Array.isArray(value.items) ||
      !("siguiente_cursor" in value) || (value.siguiente_cursor !== null && typeof value.siguiente_cursor !== "string")) throw new Error("Respuesta de publicaciones inválida.");
  return {
    siguiente_cursor: value.siguiente_cursor,
    items: value.items.map((item: Record<string, unknown>) => {
      if (!item || !Number.isSafeInteger(item.id_publicacion) || Number(item.id_publicacion) < 1 || !Number.isSafeInteger(item.precio) || Number(item.precio) < 0 || Number(item.precio) > 10000000) throw new Error("Publicación inválida.");
      const place = (value: unknown): PublicationPlace | null => {
        if (!value || typeof value !== "object" || !("id" in value) || !Number.isSafeInteger(value.id) ||
            !("nombre" in value) || typeof value.nombre !== "string") return null;
        return { id: Number(value.id), nombre: value.nombre };
      };
      const region = place(item.region), comuna = place(item.comuna);
      const author = item.autor as Record<string, unknown> | null;
      const text = (name: string) => typeof item[name] === "string" ? item[name] as string : null;
      return {
        id_publicacion: item.id_publicacion as number,
        ...(typeof item.oculta_por_moderacion === "boolean" ? { oculta_por_moderacion: item.oculta_por_moderacion } : {}),
        id_arriendo: Number.isSafeInteger(item.id_arriendo) && Number(item.id_arriendo) > 0 ? Number(item.id_arriendo) : null,
        titulo: text("titulo") || "Publicación sin título", precio: item.precio as number,
        region, comuna, fecha_publicacion: text("fecha_publicacion"),
        autor: author && Number.isSafeInteger(author.id_usuario) && typeof author.nombre === "string" ? {
          id_usuario: Number(author.id_usuario), nombre: author.nombre, foto: publicImageURL(author.foto),
        } : null,
        reglas_arrendador: Array.isArray(item.reglas_arrendador) ? item.reglas_arrendador.filter((rule): rule is string => typeof rule === "string") : [],
        ubicacion: text("ubicacion") || [comuna?.nombre, region?.nombre].filter(Boolean).join(", ") || "Ubicación por confirmar", tipo: text("tipo"), tipo_vivienda: text("tipo_vivienda"),
        categoria: text("categoria"), estado: text("estado"), descripcion: text("descripcion"), mascota: text("mascota"),
        cupos_totales: typeof item.cupos_totales === "number" ? item.cupos_totales : null,
        cupos_disponibles: typeof item.cupos_disponibles === "number" ? item.cupos_disponibles : null,
        imagenes: Array.isArray(item.imagenes) ? item.imagenes.filter(image => image && Number.isSafeInteger(image.id_imagen) && publicImageURL(image.url)).map(image => ({ id_imagen: image.id_imagen, url: image.url, orden: image.orden })) : [],
      };
    }),
  };
}

export function appendPublications(previous: Publication[], incoming: Publication[]): Publication[] {
  const ids = new Set(previous.map(item => item.id_publicacion));
  const result = [...previous];
  for (const item of incoming) {
    if (!ids.has(item.id_publicacion)) { result.push(item); ids.add(item.id_publicacion); }
  }
  return result;
}
