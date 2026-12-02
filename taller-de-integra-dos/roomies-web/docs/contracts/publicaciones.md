# Publicaciones v2 - S3R-C02

Implementación de la ficha S3R-C02 del backlog TI2 Sprint 3 v1.4, páginas 8,
20-21 y 42-43 (D06, D10-D12). El proceso de negocio es
`backend/services/listado-applications-service`; `backend/main` es legado.
El OpenAPI del proceso se publica en `/openapi.json`.

## Rutas y transición

| Método/ruta | Contrato |
| --- | --- |
| GET `/api/publicaciones` | Catálogo público de avisos disponibles: Arrendador/ofrezco con cupos y Compartida/busco para encontrar con quién compartir. |
| GET `/api/publicaciones/{id}` | Detalle público con autor y reglas, también después del cierre. Con sesión incluye la última postulación propia. Solo al dueño le devuelve id_arriendo. |
| GET `/api/publicaciones/{id}/detalle` | Detalle público. Incluye `id_propietario` como entero cuando el Bearer corresponde a una sesión activa con correo confirmado. |
| GET `/api/publicaciones/mias` | JWT confirmado; solo publicaciones del actor, con filtro por estado e ID de arriendo si existe. |
| POST `/api/publicaciones` | JWT confirmado; multipart; propietario derivado del JWT. |
| PUT `/api/publicaciones/{id}` | Multipart; solo propietario. Conserva fecha de publicación y origen. Se permite omitir `tipo` y `categoria` o reenviar los valores existentes. Cambiarlos devuelve 409. |
| PATCH `/api/publicaciones/{id}/cerrar` | Solo propietario; conserva imágenes e integrantes y cancela postulaciones pendientes o preseleccionadas. |
| POST `/api/publicaciones/{id}/postulaciones` | Acepta POST sin cuerpo o con `motivo_postulante` opcional. Si se envía, debe ser texto no vacío después de recortar espacios, de hasta 1.000 caracteres y sin NUL. La lectura requiere ser el postulante o el propietario autorizado. |
| GET `/api/regiones` | Catálogo nacional acotado, sin paginar. |
| GET `/api/regiones/{id}/comunas` | Comunas de esa región. |

`/api/publicaciones/buscar`, `/api/mis-publicaciones` y `/{id}/detalle` son alias
de transición. Los dos listados ahora devuelven un envelope; los consumidores web
se actualizan en este cambio. TI4 debe adoptar el mismo contrato antes de integrar.
Match adapta el envelope al arreglo anterior de hasta 100 resultados en
`/conexiones/publicaciones/buscar`; ese alias no sustituye al catálogo paginado.
Se conservan `id`, `cupos` e `imagen` como alias de transición, además de los
campos canónicos `id_publicacion`, `cupos_totales` e `imagenes`.
`tipo` identifica el origen (`Arrendador` para ofrecer un espacio, `Compartida`
para buscar con quién compartir); `categoria` debe corresponder a `ofrezco` y
`busco`, respectivamente. Ambos tipos aparecen en el catálogo mientras estén
disponibles. Postularse a un aviso Arrendador sigue el flujo de postulaciones;
contactar a quien publica un aviso Compartida envía una solicitud de conexión.
`tipo_vivienda` es
`casa`, `departamento` o `habitacion`. El DTO incluye región y comuna con ID y
nombre, autor público resumido y la fecha original. Las referencias geográficas
de datos heredados y el autor sin perfil disponible pueden ser nulos.

La web solicita el motivo al postular. El contrato de la API mantiene el campo opcional y el POST legado para conservar compatibilidad con Expo; esta integración no cambia ese contrato móvil.

## Listas, filtros y disponibilidad

Respuesta: `{"items": [...], "siguiente_cursor": "..."}`; cursor final `null`.
`limite` predeterminado 20, rango 1-100. Orden SQL keyset por
`fecha_publicacion DESC, id_publicacion DESC`. El cursor está firmado, asociado
a filtros/cuenta/lista y se devuelve sin interpretar. No es un snapshot de datos
concurrentes. Cambiar filtros o cuenta inicia una lista nueva.

Filtros combinables: `consulta`, `precio_min`, `precio_max`, `tipo_vivienda`,
`mascota`, `categoria`, `id_region`, `id_comuna`, `cupos_disponibles`.
`cupos_disponibles=n` compara exactamente capacidad menos ocupación confirmada;
`cupos_min=n` conserva temporalmente la comparación mínima. Combinarlos produce
422. `offset` se rechaza. Los alias antiguos `tipo` (vivienda), `mascotas` y
`personas` conservan su semántica anterior durante la transición; la web usa los
campos canónicos. El selector web ofrece las comunas de La Araucanía (CUT 9);
la API conserva las demás regiones y valida siempre la pareja región/comuna.

Una ocupación desconocida se expresa como `null` en el detalle y excluye el aviso
del catálogo de vacantes. Las nuevas publicaciones parten de ocupación cero.
La copia versionada recibe confirmaciones internas de Convivencia; su integración
remota y la garantía de admisión concurrente corresponden a C03/C04/F01.

## Formulario e imágenes

Campos obligatorios: `titulo`, `descripcion`, `precio`, `cupos_totales`, `tipo`,
`tipo_vivienda`, `id_region` e `id_comuna`. `mascota` es opcional y por defecto vale `no`.
La interfaz y la validación de escritura admiten de 1 a 10 personas y un precio
entero de $0 a $10.000.000 CLP. Al escribir fuera del rango, el formulario web
ajusta inmediatamente el valor al extremo más cercano. La API rechaza valores
fuera del rango con 422. En `Compartida`, el precio corresponde a
cada persona y el aviso representa una búsqueda; no concede cupos de un arriendo
propio ni usa la aceptación de postulaciones de Arrendador.
Si se omite `categoria`, el servicio deriva `ofrezco` para Arrendador y `busco`
para Compartida. El tipo original se conserva al editar. La web ofrece ambos
formularios en dos pasos, con borradores separados por cuenta y tipo de aviso.
La vista previa y el detalle permiten recorrer las cinco fotos con flechas y
miniaturas; las fotos nuevas solo se suben al confirmar la publicación.
`reglas_arrendador` admite una lista JSON opcional de hasta 20 textos de 300 caracteres.
Omitir las reglas en una edición las conserva. Cambiarlas cuando el aviso está Activa o Cerrada devuelve 409.
La API deriva `ubicacion` del catálogo si el cliente omite el texto. Se siguen aceptando
`ubicacion`, `categoria`, `permitir_comentarios` y `reglas` para clientes existentes. Precio CLP entero entre
0 y 10000000, tanto en BD `bigint` como en JSON. Fracciones y valores fuera
del rango se rechazan antes de persistir; al escribir, la interfaz ajusta el valor
al máximo. No se aceptan URLs de fotos nuevas.

Repetir el campo multipart `imagenes` para cada archivo. Al editar,
`imagenes_conservar` es una lista JSON ordenada de IDs pertenecientes al aviso;
`[]` quita todas las anteriores. Omitirla conserva las existentes. Las nuevas
se agregan después de las conservadas; la primera es portada. Máximo total 5,
JPEG/PNG/WebP, 5 000 000 bytes por archivo y 20 000 000 píxeles decodificados
acumulados por archivo. Se validan bytes, MIME y decodificación completa.

Enviar `Idempotency-Key` UUID estable y reutilizarlo al reintentar el mismo cuerpo.
Otro cuerpo con esa clave devuelve 409. El journal persiste antes de subir y usa
rutas únicas por actor/operación/contenido. El commit confirma referencias y versión;
recién después se limpian descartadas. Un fallo de upload/commit compensa objetos
nuevos; el journal permite recuperar interrupciones. La limpieza fallida queda
persistida y se reintenta. Las ediciones concurrentes comprueban versión y rechazan
el conflicto sin borrar la imagen ganadora.

Errores: 401/403 autenticación/permisos, 404 recurso ajeno/no encontrado,
409 conflicto, 413 bytes, 415 tipo, 422 validación y 503 dependencia.

## Migración y configuración

Aplicar como migrador, sobre una copia revisada de B03 y en este orden:

1. `001_publicaciones_contract.up.sql`: inventario y conversión segura del precio,
   columnas de ubicación/reglas/ocupación y restricciones.
2. `002_publication_images.sql`: referencias, versiones, journal y limpieza.
3. `003_catalogo_cut.up.sql`: catálogo CUT nacional de
   [SUBDERE, versión 2018](https://www.subdere.gov.cl/sites/default/files/documentos/CUT_2018_v04.xls),
   con hash de fuente en el SQL: 16 regiones, 346 comunas y 32 de La Araucanía.
4. `004_publication_price_limit.sql`: limita el precio a 10.000.000 CLP y aborta
   con los IDs que superen el nuevo tope para permitir una corrección explícita.

La primera migración aborta y muestra IDs con precios fraccionarios/fuera de rango;
no redondea. Los avisos heredados conservan IDs, URLs y datos; ubicación y ocupación
sin fuente quedan pendientes de conciliación. No deducirlas de texto o capacidad.
Las migraciones no se ejecutan al arrancar el servicio. Compose local solo las
aplica automáticamente al inicializar un volumen nuevo; los volúmenes existentes
requieren la migración controlada, sin borrarlos.

Configurar solo en Listado `ROOMIES_CURSOR_SECRET` (aleatorio, mínimo 32 caracteres,
estable entre réplicas y reinicios), `ROOMIES_SUPABASE_PROJECT_REF` y
`ROOMIES_SUPABASE_STORAGE_KEY`. Una clave privilegiada de Storage puede omitir RLS:
su alcance no queda limitado al bucket por usar este adaptador. Guardarla solo en
el servicio backend; el adaptador fija `publicaciones` y genera las rutas.
Admite claves `sb_secret_` mediante `apikey` y claves JWT `service_role` mediante
`apikey` y Bearer; consultar las [limitaciones de claves de Supabase](https://supabase.com/docs/guides/getting-started/api-keys).

Crear/verificar el bucket mediante la API administrativa de Supabase Storage:
POST `/storage/v1/bucket` con
`{"id":"publicaciones","name":"publicaciones","public":true,"file_size_limit":5000000,"allowed_mime_types":["image/jpeg","image/png","image/webp"]}`.
Si existe, PUT `/storage/v1/bucket/publicaciones` con la misma configuración.
Usar la clave backend mediante variables seguras, sin copiarla a logs o evidencias.
Comprobar con GET `/storage/v1/bucket/publicaciones` esos tres atributos.

No crear políticas INSERT/UPDATE/DELETE para `anon` o `authenticated` sobre ese
bucket. Revisar políticas existentes de `storage.objects` (incluidas `ALL` y las
permisivas globales) y probar que ambos roles no pueden escribir. La lectura pública
permite leer a quien conozca la URL. Las referencias viven en el esquema de Listado;
el backend elimina objetos por Storage API, sin borrar filas de `storage.objects`.

Gateway y BFF aceptan 26 000 000 bytes, suficientes para cinco archivos máximos
más campos/cabeceras multipart. El Gateway conserva boundary e Idempotency-Key.
Mantener ese límite en el ingress del despliegue. El BFF obtiene el token de sesión.

Referencias oficiales: [buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals),
[permisos](https://supabase.com/docs/guides/storage/security/access-control) y
[carga](https://supabase.com/docs/guides/storage/uploads/standard-uploads).

La validación local y los pendientes de integración se registran en
[`../S3R-C02.md`](../S3R-C02.md). La configuración actual de destinos PostgreSQL
todavía depende de B03 para Kubero; este cambio no acredita un despliegue remoto.
