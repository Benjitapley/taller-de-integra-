# Evidencia — M4S3-D04 · Aplicar revocación de convivencia y limpiar simulaciones

Ficha: `Roomies_Backlog_TI4_Sprint3_v1.0.pdf`, M4S3-D04 (25/11 · 3 h · P0). Dependencias: D01–D03; B04; TI2 F03 (retiro por el dueño). Referencia TI2: Larenas F03; Yamaguchi E05.
Contrato: pertenencia y permisos actuales de la API (v2 §6.2–6.4 y §1.4: un arriendo ajeno o del que te retiraron responde **403 `sin_permiso`**, historial incluido; `GET /api/arriendos/mio` responde **404** si no hay arriendo activo).

**Estado: implementado y verificado de forma automatizada y con el mock. El criterio «Persona retirada pierde espacio activo» solo queda acreditado cuando se ejecute la sección 4 contra la API real de F03.**

## 1. Qué cambió

| Requisito de la ficha | Cómo se cumple |
| --- | --- |
| Tras el retiro, refrescar pertenencia y eliminar datos privados en memoria | Nuevo almacén compartido `stores/accesoConvivencia.ts` (`desconocido` / `con_acceso` / `sin_acceso`). Mi arriendo, el chat y las tareas **avisan** lo que descubren y **reaccionan** a lo que descubren las otras: cuando una detecta el retiro, las tres borran lo suyo (integrantes, mensajes y envíos en curso, tareas, mi id, operaciones). Antes, cada pantalla solo se enteraba con su propio 403 y las de la pila de navegación conservaban datos |
| Bloquear envío/lectura y tareas desde rutas directas | Con el acceso ya revocado, el chat y las tareas **no hacen ninguna petición** (ni al enfocar, ni al reintentar, ni al cambiar de filtro, ni al crear/completar/enviar). En una ruta directa sin estado previo, `/convivencia/tareas` pasa primero por Mi arriendo (404 → «Todavía no tienes un arriendo activo») y `/arriendo/chat` recibe el 403 del servidor. El servidor sigue siendo quien decide |
| Evitar que volver atrás recupere datos | La revocación vacía también las pantallas que quedaron debajo en la pila (Mi arriendo muestra «sin pertenencia»). Los borradores del chat se limpian |
| Limpiar al logout / cambio de cuenta | `ConvivenciaAccesoProvider` crea un almacén por cuenta y lo limpia al desmontarse; los controladores y Mi arriendo ya se recreaban por cuenta y descartan respuestas tardías |
| App en segundo plano | Al volver a `active` se vuelve a consultar Mi arriendo (si ya se sabía algo): un retiro ocurrido mientras la app dormía vacía las pantallas sin tocarlas |
| Petición en vuelo | Toda respuesta que llega después de la revocación se descarta (envío de mensaje, completar tarea, lecturas) y no devuelve datos ni acceso |
| Último miembro | El arriendo finalizado da 404 en Mi arriendo → se trata igual que un retiro |
| Rol responsable vacante | `id_responsable: null` es un arriendo válido y no bloquea chat ni tareas (probado) |
| Desactivar accesos a recordatorios/documentos fuera de alcance | No existen entradas en el camino real: recordatorios y documentos solo aparecen en archivos del dashboard demostrativo (prueba estática), que solo se monta con `EXPO_PUBLIC_CONVIVENCIA_DEMO=1` |
| Limpiar simulaciones | Sin modo demo: la tarjeta «Chats» (con el contador de muestra) desaparece de la pestaña Chat, y `/chats` y `/chats/[id]` muestran «Esta función aún no está disponible» en lugar de conversaciones de muestra. `/convivencia/tareas` muestra tareas reales. Una prueba estática verifica que ningún archivo del camino real importe datos o almacenes de demostración |

**«Comprobar de nuevo»:** en la pantalla «Ya no tienes acceso» (chat y tareas) hay un botón que vuelve a consultar Mi arriendo. Si la API confirma de nuevo la pertenencia (p. ej. te aceptaron en otro arriendo), el chat y las tareas se recargan solos; si no, no pasa nada. Un fallo de red al comprobar **no** concede ni quita acceso.

Decisiones: el acceso nunca se concede por silencio (solo la API lo confirma); un error transitorio (red, 5xx) no borra datos; `404` en la primera carga sigue siendo un error recuperable (ruta no desplegada), como en D02/D03.

## 2. Verificación automatizada

| Comprobación | Resultado |
| --- | --- |
| `npm run test:acceso` | 22 pruebas, 0 fallos |
| `test:http` 23 · `test:perfil` 19 · `test:publicaciones` 6 · `test:convivencia` 11 · `test:arriendos` 64 · `test:chat` 44 · `test:tareas` 48 | 0 fallos |
| `npx tsc --noEmit` | Sin errores |
| `npx expo lint` | **No ejecutado** por quien preparó el parche (el resolvedor nativo de ESLint no corre en su entorno); correrlo localmente |

Escenarios cubiertos por `test:acceso` (almacén de Mi arriendo, controlador del chat y de las tareas reales conectados al mismo almacén): retiro con el chat abierto; con las tareas abiertas; durante una operación en vuelo; app en segundo plano; último miembro; responsable vacante; fallo de red sin pérdida de datos; sin peticiones al enfocar tras la revocación; reingreso con «Comprobar de nuevo»; comprobación vieja que no pisa una revocación o un cambio de cuenta; cuenta nueva sin herencia; y las tres pruebas estáticas de limpieza de simulaciones.

## 3. Ensayo con el mock (no acredita nada)
`npm run mock:arriendos`; en `.env.local`, `EXPO_PUBLIC_API_URL` al mock y `EXPO_PUBLIC_CONVIVENCIA_DEMO` sin definir. Abrir `/__tareas/tareas` (arriendo 7 con tu usuario).
1. Abre Mi arriendo, entra al chat y a «Organización de la casa» (deja una abierta debajo de la otra).
2. Abre `http://<host>:8787/__retiro` (simula el retiro). Actualiza el chat o tira para refrescar las tareas: ves «Ya no tienes acceso…». Vuelve atrás: Mi arriendo muestra «Todavía no tienes un arriendo activo» y ninguna lista.
3. Con la app minimizada, llama a `/__retiro`, vuelve a la app: las pantallas ya están vacías.
4. «Comprobar de nuevo» sigue mostrando «sin acceso» mientras dure el retiro; tras `/__reingreso`, reabre el chat y las tareas.
5. Cierra sesión y entra con otra cuenta: no ves nada de la anterior. En la pestaña Chat no aparece «Chats»; `/chats` muestra «no disponible».

## 4. Recorrido de cierre contra la API real (pendiente de F03)
Registrar: SHA móvil `____` · SHA backend `____` · fecha `____` · dispositivo `____` · Gateway `____`.

| # | Caso (evidencia exigida) | Pasos | Esperado | Resultado |
| --- | --- | --- | --- | --- |
| 1 | Retiro con pantalla abierta | Cuenta B con el chat abierto y las tareas debajo; el dueño la retira (web o móvil) | Al actualizar/refrescar, «Ya no tienes acceso»; al volver atrás, Mi arriendo sin datos; por API 403 | ☐ |
| 2 | App en segundo plano | Cuenta B minimizada; el dueño la retira; B vuelve a la app | Pantallas vacías sin interacción; Mi arriendo «sin arriendo» | ☐ |
| 3 | Petición en vuelo | B envía un mensaje / completa una tarea justo al retirarla | El mensaje o la tarea no quedan en pantalla ni como enviados | ☐ |
| 4 | Último miembro | Se retira al último integrante | Arriendo finalizado y aviso cerrado; Mi arriendo 404 → sin datos | ☐ |
| 5 | Responsable vacante | Retirar al responsable | Los demás siguen usando chat y tareas sin bloqueos | ☐ |
| 6 | Cuenta nueva | Cerrar sesión de B y entrar con C (sin arriendo) | C no ve nada de B | ☐ |
| 7 | Ruta directa | Abrir `/arriendo/chat` y `/convivencia/tareas` con la cuenta retirada | Sin datos; el servidor responde 403 | ☐ |
| 8 | Reingreso | Aceptar de nuevo a B (otro arriendo) y pulsar «Comprobar de nuevo» | Chat y tareas del arriendo nuevo, sin rastro del anterior | ☐ |
| 9 | Alcance | Sin modo demo, revisar Chat y `/chats` | Sin «Chats» ni mocks; sin recordatorios/documentos | ☐ |

Adjuntar capturas/video con datos de prueba y los JSON (403/404) sanitizados; sin JWT.

## 5. Limitaciones conocidas
- El cliente HTTP no lee el código del cuerpo del error: un 403 de las tareas puede ser «ya no eres integrante» o «no eres el asignado»; para distinguirlos la app relee la lista (ver D03).
- Un 403 por correo sin verificar tampoco se distingue del retiro; no aplica a lecturas, solo a escrituras.
- El retiro se detecta cuando la app hace una petición, la retoma del segundo plano o se enfoca una pantalla (no hay Realtime ni push, por decisión de alcance).
- Los accesos a recordatorios/documentos que viven en el dashboard demo no se borraron del código (se preservan para evolución posterior): solo están desactivados fuera del modo demo.
