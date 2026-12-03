/**
 * DTOs de creación de publicaciones (M4-C07).
 *
 * Contrato contrastado con el CÓDIGO de listado-applications-service
 * (app/api/routes.py y app/domain/publications.py); no hay OpenAPI publicado.
 * Se crea con POST /api/publicaciones como formulario multipart. Campos que el
 * Para Arrendador, el Gateway recibe el formulario multipart con titulo,
 * descripcion, precio, id_region, id_comuna, tipo_vivienda, cupos_totales,
 * mascota, tipo, categoria, ubicacion y reglas (opcional). El autor sale del JWT.
 *
 * Reglas que valida el servicio y conviene conocer:
 *  - Una publicación `tipo` "Arrendador" debe llevar `categoria` "ofrezco".
 *  - `categoria` no se pregunta en el formulario: se deriva del origen
 *    (Arrendador = "ofrezco", Compartida = "busco"; ver CATEGORIA_POR_ORIGEN).
 *  - `tipo_vivienda` va en minúscula para Listado y `categoria` es "ofrezco".
 *  - precio es CLP entero y cupos_totales >= 1.
 *
 * No se envían (el servicio los rechazaría con 422), aunque el formulario móvil
 * los recoge. Pedir a TI2 que los agregue:
 *  - `enlace_referencia` (solo Compartida).
 *  - `permitir_comentarios`, `tipos_mascotas_aceptadas` y
 *    `condiciones_mascotas` se omiten porque Listado los rechaza.
 *  - Las fotos se envían repitiendo el campo `imagenes`.
 */

export type CategoriaPublicacionDto = "busco" | "ofrezco";

export interface PublicacionCreateBaseDto {
  titulo: string;
  descripcion: string;
  precio: number;
  id_region: number;
  id_comuna: number;
  tipo_vivienda: string;
  cupos_totales: number;
  mascota: "si" | "no";
}

export interface PublicacionArrendadorCreateDto extends PublicacionCreateBaseDto {
  tipo: "Arrendador";
  categoria: "ofrezco";
  ubicacion: string;
  reglas?: string[];
}

export interface PublicacionCompartidaCreateDto extends PublicacionCreateBaseDto {
  tipo: "Compartida";
  enlace_referencia?: string;
}

export type PublicacionCreateDto =
  | PublicacionArrendadorCreateDto
  | PublicacionCompartidaCreateDto;


export interface PublicacionCreadaResponse {
  id: number;
  mensaje?: string;
}
