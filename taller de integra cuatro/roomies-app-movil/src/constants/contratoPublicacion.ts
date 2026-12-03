import type { TipoVivienda } from "@/types/Publicacion";

export const REGION_INICIAL = "La Araucanía";
export const CATEGORIA_LISTADO = "ofrezco" as const;
export const MAX_LARGO_UBICACION = 250;
export const ESTADO_HTTP_CREADA = 201;

/** Listado espera estos valores en minúscula. */
export const TIPO_VIVIENDA_API_LISTADO: Record<TipoVivienda, TipoVivienda> = {
  casa: "casa",
  departamento: "departamento",
  habitacion: "habitacion",
};

export const MAX_REGLAS_ARRENDADOR = 20;
export const MAX_CARACTERES_REGLA = 300;
export const PRECIO_MAXIMO = 10_000_000;
export const MAX_IMAGENES_ARRENDADOR = 5;
export const CAMPO_REGLAS_LISTADO = "reglas" as const;
