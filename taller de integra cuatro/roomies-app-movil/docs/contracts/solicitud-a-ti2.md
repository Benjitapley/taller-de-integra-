# Qué necesita TI4 de TI2 (dev-web) para alinear conexiones, comunicación y datos

Motivo: la app móvil se construyó contra el **Contrato de microservicios v2 (18/11)** y el backlog TI2 v1.4. Antes de integrar contra la API real y la base en Kubero necesitamos las fuentes reales para que cada DTO, error y regla coincida con lo desplegado. Todo lo que sigue es lectura (no hace falta dar acceso de escritura).

## A. Código y contratos (lo más importante)
1. **Repositorio o zip de `dev-web` y `main`** con el SHA que se va a desplegar (el último que tenemos es `a798f3c`; el móvil se auditó contra `34b4301`).
2. **OpenAPI / `docs/contracts/`** de los cinco servicios: `auth-users`, `listado-applications`, `match-conexion`, `convivencia-mensajeria`, `reputacion-historial-reportes`, y del **Gateway** (prefijos enrutados, límites de tasa, CORS).
3. **Ejemplos JSON reales** (sanitizados) de cada endpoint que usa el móvil, con éxito y con error: `GET /api/arriendos/mio`, `/{id}`, `/{id}/integrantes`; conversaciones y mensajes; tareas (GET/POST/PATCH/PATCH estado); `POST /api/arriendos/{id}/expulsiones`; perfil `GET/PATCH /api/usuarios/me`; reportes. Incluyendo el cuerpo de error (¿`{codigo, mensaje, detalles}` o `{detail, code}`?).
4. **Las rutas y DTO que consume la web**: `frontend-next/src/features/{convivencia,publicaciones,perfil,reportes}` y el BFF (`src/app/api` o `web-api`) y los tipos TypeScript. Sirven para usar los mismos nombres de campo y alias que la web.

## B. Base de datos (para que los datos coincidan con las tablas)
5. **El SQL/migraciones finales** (B03) de cada esquema y el **MER corregido** (Lucid, ~15/11): nombres de columna, tipos (ids `bigint`, precio `bigint`/`numeric(12,0)`), restricciones únicas (p. ej. `event_key`, `(conversación, emisor, id_cliente)`), y el **mapa DTO ↔ columna** que menciona el backlog (`id_usuario_reportado`↔`id_usuario_objetivo`, `id_responsable`↔`id_asignado`, `acepta_mascotas`↔`mascota`).
6. **Datos de prueba sembrados** en Kubero: 1 arriendo con 3 cupos y 2 integrantes, un dueño no residente, un admin, una cuenta sin arriendo, una cuenta ya retirada; ≥ 45 tareas y ≥ 45 mensajes (para probar 3 páginas); mensajes anteriores a la fecha de ingreso de un integrante tardío; tareas pendientes asignadas a quien luego se retira.

## C. Entorno y cuentas
7. **URL del Gateway**, versión/SHA desplegado por servicio y confirmación de que `/internal/*` no se expone.
8. **Proyecto Supabase** (URL, `anon key` pública, algoritmo de firma/JWKS) y las **URLs de redirección** que hay que registrar para el móvil (enlace de confirmación y recuperación).
9. **Cuentas de prueba** con correo verificado: `ANA` y `BETO` (integrantes del mismo arriendo), `DUENO` (arrendador dueño del aviso), `ADMIN` (`app_metadata.rol = admin`), `RETIRADO`. Con ellas corremos `npm run verificar:contrato` (ver `docs/qa/convivencia.md`).

## D. Decisiones que deben confirmar (hoy son diferencias o dudas)
| # | Pregunta | Por qué importa |
| --- | --- | --- |
| 1 | ¿Cuerpo de error `{codigo, mensaje, detalles}` (contrato 1.4) o `{detail, code}` (base 18/11)? | La app distingue «sin arriendo» (404 con código) de «ruta no desplegada» (404 sin código) |
| 2 | ¿`GET /api/arriendos/{id}/integrantes` lo puede leer el **dueño no residente**? | El retiro desde el móvil (B04) lo necesita |
| 3 | Retiro: ¿`confirmo` o `confirmar`? | Hoy el contrato y la PR #37 no coinciden |
| 4 | ¿`GET /api/usuarios/me` devuelve `id_usuario`? | Saber cuáles tareas/mensajes son del usuario |
| 5 | ¿Qué devuelven `PATCH /api/tareas/{id}` y `/estado`? (¿la tarea completa?) | La app exige la tarea con el estado pedido |
| 6 | ¿Orden y nombre del cursor de tareas (`cursor`)? ¿`Idempotency-Key` en `POST` de tareas y reportes? | Duplicados al reintentar |
| 7 | ¿Notificaciones solo de lectura (contrato v2) o con `PATCH`? | A05 móvil asumía marcar leída/descartada |
| 8 | ¿Existe `GET /api/publicaciones/{id}/cupos`? | El móvil lo usa; el contrato v2 no lo define |
| 9 | ¿Qué responden **exactamente** los recursos del arriendo tras un retiro: 403 (contrato) o 404? | La revocación del móvil depende de ello |
| 10 | ¿Fecha de despliegue de C05 (tareas) y F03 (retiro)? | Hoy la integración real de D03/D04 está bloqueada |

## E. Qué hace TI4 con esto
- Ajusta los adaptadores (`src/services/*Service.ts`) y los tipos (`src/types/api`) a los DTO reales, y corrige la simulación `tests/helpers/servidorContrato.mjs` si difiere.
- Ejecuta `npm run verificar:contrato` y pega la tabla en `docs/qa/convivencia.md` (sección 3) sin maquillar diferencias.
- Entrega a TI2 la lista de diferencias para que decidan de qué lado se corrigen.
