# Acta de verificación — M4S3-D05 · Convivencia en dispositivo y prueba cruzada

Ficha: `Roomies_Backlog_TI4_Sprint3_v1.0.pdf`, M4S3-D05 (26/11 · 4 h · P0). Dependencias: D02–D04 (y D01); evidencia parcial el 24, candidato preliminar el 25. Referencia TI2: Larenas F01–F03; Cabrera C05/C06; Yamaguchi E06. Se entrega a Javier (B06) para el cierre del candidato.

> **Estado honesto.** Lo que está acreditado hoy es el comportamiento de la app contra una **simulación del contrato** (sección 2) y contra el mock. **Nada de esto es evidencia del celular físico ni de la API real de TI2.** La ficha solo pasa a Finalizado cuando las secciones 3 y 4 estén completas con SHA, dispositivo y respuestas reales. Un `/health` o una prueba con fixtures no cuentan (backlog TI2 §7).

## 1. Qué se actualizó en las pruebas (ficha: «actualizar pruebas basadas en demo»)
- `tests/convivencia.test.mjs`: las 7 pruebas que ejercitan el almacén y el chat de **demostración** quedaron marcadas «[solo demo]» (ya no son el camino real); las de navegación/sesión siguen vigentes.
- El camino real se prueba en: `miArriendo` (D01), `chatArriendo` (D02), `tareasArriendo` (D03), `accesoConvivencia` (D04) y `convivenciaContrato` (D05, nuevo).

## 2. Verificación automatizada (sin dispositivo)

| Suite | Pruebas | Qué cubre |
| --- | --- | --- |
| `test:http` · `test:perfil` · `test:publicaciones` · `test:convivencia` | 23 · 19 · 6 · 11 | Regresión de sesión, perfil, publicaciones y navegación |
| `test:arriendos` | 64 | Mi arriendo e integrantes (D01) |
| `test:chat` | 44 | Chat persistente, paginación, reintentos (D02) |
| `test:tareas` | 48 | Tareas, asignación, completado (D03) |
| `test:acceso` | 22 | Revocación, segundo plano, simulaciones fuera (D04) |
| `test:contrato` | 13 | **Dos integrantes + dueño no residente + admin + retirado** contra un servidor en memoria con las reglas del contrato v2 (cap. 6) y D04 de TI2, usando los servicios y controladores reales de la app; y pruebas del propio verificador |

`test:contrato` comprueba, entre otras cosas:
- Ana y Beto conversan; un ingreso tardío no ve lo anterior a su fecha de ingreso; un envío cuya respuesta se pierde no se duplica al reintentar.
- El dueño del aviso, un admin y un tercero reciben 403 en chat y tareas (también por id directo) y no logran guardar nada; el dueño sí ve arriendo e integrantes.
- Ana crea una tarea para Beto; solo Beto la completa; Ana recibe 403 **sin perder acceso**; una Completada no se reabre ni se reasigna; asignar a quien no es integrante da 422.
- Solo el dueño retira (integrante, responsable y admin reciben 403; motivo vacío o sin confirmación dan 422; repetir es inocuo). Tras el retiro: Beto pierde chat, tareas y Mi arriendo; las tareas pendientes de Beto quedan sin asignar y las completadas no cambian; Ana sigue igual.
- Responsable vacante y último integrante.
- Trazabilidad (actor y objetivo de cada mutación) y que el rol admin no retira.

`npx tsc --noEmit`: sin errores. `npx expo lint`: **no ejecutado** por quien preparó el parche (el resolvedor nativo de ESLint no corre en su entorno); correrlo localmente.

## 3. Verificación contra la API real (por correr) — registra diferencias de contrato

Con cuentas de prueba (ANA y BETO integrantes del mismo arriendo; DUENO = arrendador dueño del aviso; ADMIN; opcional RETIRADO):

```
API_URL=https://<gateway> TOKEN_ANA=... TOKEN_BETO=... TOKEN_DUENO=... TOKEN_ADMIN=... [TOKEN_RETIRADO=...] \
  npm run verificar:contrato            # solo lecturas
  npm run verificar:contrato -- --mutaciones   # además crea una tarea y un mensaje de prueba
```
Imprime una tabla Markdown (caso · esperado · obtenido · ✅/❌) lista para pegar aquí, usa los **adaptadores reales de la app** para validar la forma de las respuestas y termina con código 1 si hay diferencias. Los tokens son `access_token` de Supabase de cuentas de prueba; no se guardan ni se imprimen. Pegar la salida sanitizada:

> _(pendiente: pegar tabla)_ · SHA backend `____` · SHA móvil `____` · fecha `____`

## 4. Recorrido en celular físico + web de otro usuario (por correr)

Registrar: SHA/build móvil `____` · dispositivo `____` · Gateway `____` · SHA backend `____` · fecha `____`.

| # | Caso (evidencia exigida) | Pasos | Esperado | Resultado | Evidencia |
| --- | --- | --- | --- | --- | --- |
| 1 | Pertenencia | Ana (celular) abre Mi arriendo | Integrantes y cupos reales; Beto lo ve igual desde otro dispositivo | ☐ | |
| 2 | Historial | Beto (web) envía; Ana (celular) actualiza; Ana envía | Ambos ven los mensajes una vez y en orden; un ingreso tardío no ve lo anterior | ☐ | |
| 3 | Reintento | Cortar la red al enviar y reintentar | Un solo mensaje para todos | ☐ | |
| 4 | Tareas cruzadas | Tarea creada/asignada en web; completada en el celular (y al revés) | Estado Completada en ambos; ajeno recibe 403 | ☐ | |
| 5 | Dueño no residente | El dueño abre el chat y las tareas por URL/ruta directa | 403, sin datos | ☐ | |
| 6 | Retiro | El dueño retira a Beto con el chat y las tareas abiertos en su celular | «Ya no tienes acceso»; Mi arriendo sin datos; sus pendientes quedan sin asignar; cupo +1 | ☐ | |
| 7 | Revocación por API | Con el token de Beto: `GET /api/conversaciones/{id}/mensajes` y `PATCH /api/tareas/{id}/estado` | 403 en ambos, historial incluido | ☐ | |
| 8 | Reinicio | Cerrar la app y reiniciar el servicio | Mensajes, tareas y pertenencia persisten | ☐ | |
| 9 | Segundo plano | Minimizar la app de Beto, retirarlo, volver | Pantallas vacías sin interacción | ☐ | |
| 10 | Último miembro / responsable vacante | Retirar al responsable y luego al último | Los demás siguen sin bloqueo; el último deja el arriendo finalizado | ☐ | |

Adjuntar capturas o video con datos de prueba (sin JWT ni correos reales).

## 5. Diferencias de contrato conocidas (registrar; no se simula éxito)

| # | Diferencia o duda | Impacto en la app | Quién la resuelve |
| --- | --- | --- | --- |
| 1 | La base TI2 (18/11) responde errores como `{detail, code}`; el contrato 1.4 define `{codigo, mensaje, detalles}` | La app lee `codigoServicio` de ambos; un 404 sin código se trata como «servicio no disponible», no como «sin arriendo» | TI2 (Parra/Larenas) |
| 2 | `GET /api/arriendos/{id}/integrantes` para el **dueño no residente** (PR #37 podría permitirlo solo a miembros) | El retiro del dueño (B04, Javier) necesita leerlo | Larenas F01 / Yamaguchi E05 |
| 3 | `confirmo` (contrato 6.2) frente a `confirmar` (PR #37) en el retiro | B04 debe usar el campo publicado | Larenas F03 |
| 4 | `GET /api/usuarios/me` debe traer `id_usuario` | Sin él, «Marcar como completada» usa el integrante `es_yo`; si tampoco, no se ofrece | Valderrama A02 |
| 5 | Forma de la respuesta de `PATCH /api/tareas/{id}` y `/estado` (¿la tarea completa?) | La app exige la tarea completa con el estado pedido | Cabrera C05 |
| 6 | Orden de la lista de tareas y nombre del parámetro (`cursor`) | La app ordena pendientes primero y por id; envía `cursor` | Cabrera C05 |
| 7 | `Idempotency-Key` en `POST` de tareas (el cliente HTTP no envía cabeceras) | Un reintento manual tras perder la respuesta puede duplicar | TI4 (A07) + TI2 |
| 8 | El 403 de tareas no distingue «no eres el asignado» de «ya no eres integrante» sin leer el código del cuerpo | La app relee la lista para desambiguar | TI4 (httpClient) |
| 9 | Notificaciones: TI4 A05 prevé `PATCH` (leída/descartada); contrato v2 y TI2 v1.4 solo consulta | A05 debe ajustarse a solo lectura | TI4 (Gustavo) / TI2 |
| 10 | `GET /api/publicaciones/{id}/cupos` (TI4 B03) no figura en el contrato v2 | El detalle debería usar `cupos_disponibles` del detalle | TI4 (Javier) / Cabrera |

## 6. Entrega a Javier (B06) — completar al cierre
SHA/build móvil `____` · dispositivo `____` · SHA y digest backend desplegados `____` · versión de contrato `v2 + anexo 18/11` · migraciones aplicadas `____` · URL Gateway `____` · defectos abiertos y responsable `____`.
Un defecto que impida el recorrido bloquea B06; registrarlo no equivale a aprobarlo.

## 7. Limitaciones
- La simulación del contrato la escribió TI4: si la API real se comporta distinto, se corrige **allí y en la app**, no se ajusta la prueba para que pase.
- El retiro se detecta al hacer una petición, enfocar una pantalla o volver del segundo plano (sin Realtime ni push, por alcance).
- El chat no tiene historial tras un retiro (D02 de TI2); no hay lectura histórica.
