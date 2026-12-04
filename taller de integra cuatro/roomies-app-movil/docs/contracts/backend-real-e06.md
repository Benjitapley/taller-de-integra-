# Respuestas reales del backend de TI2 (Kubero TEST, E06) y cómo las lee la app

Fuente: `docs/contracts/S3R-E06-TI4.md` y `docs/evidence/E06/convivencia-executed.json` del repo web (`dev-web`).
Gateway TEST: `https://roomies-gateway-test.inf.uct.cl` (sin `/api` al final en `EXPO_PUBLIC_API_URL`).

| Recurso | Backend real | Lectura en la app |
| --- | --- | --- |
| `GET /api/arriendos/mio` | `{id_arriendo, id_publicacion, id_responsable, estado, cupos_totales, version_capacidad, ocupacion}` (sin `rol`/`es_responsable`) | D01: `ocupacion` y `version_capacidad` ya se leen; el responsable se deduce de `id_responsable` |
| Tras expulsión | `GET /mio` → **404 `RENTAL_NOT_FOUND`** (la pertenencia deja de estar `Activa`) | D01/D04: «sin arriendo» y limpieza de datos |
| `GET /api/arriendos/{id}/integrantes` | `{items:[{id_usuario, nombre|null, fecha_ingreso, activo, es_responsable}], siguiente_cursor, puede_retirar}` | **Ajustado**: `nombre` null → «Integrante»; `activo:false` se oculta |
| Mensajes | `{id_mensaje, id_conversacion, id_remitente, nombre_remitente, contenido, fecha_envio, id_cliente?}`; POST responde 200 | **Ajustado**: se aceptan `id_remitente`/`fecha_envio` (y los alias del contrato v2); se muestra `nombre_remitente` |
| Historial | `?limite=&antes=` → `{items, siguiente_cursor}` | Sin cambios |
| Expulsado en chat/tareas | 403 `{detail, code, codigo:"sin_permiso"}` | D02/D03/D04 sin cambios |
| Tareas | página con `id_usuario_actual`; crear 201; completar solo el asignado (403 `TASK_FORBIDDEN`) | **Ajustado**: `id_usuario_actual` completa «mis tareas» cuando el perfil no trae `id_usuario` |
| Retiro | `POST /api/arriendos/{id}/expulsiones` `{id_usuario, motivo, confirmo:true}` → 200 `{id_arriendo, id_usuario, estado, integrantes_activos, cupos_disponibles}` | Campo `confirmo` (el backend acepta también `confirmacion`) |

Pendiente de confirmar con TI2: idempotencia al crear tareas (hoy el backend no usa `Idempotency-Key`); ejemplo ejecutado de `/mio` tras expulsión en el entorno desplegado; cuentas de prueba.
