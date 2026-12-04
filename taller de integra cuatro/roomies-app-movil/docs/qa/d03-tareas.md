# Evidencia — M4S3-D03 · Persistir tareas, asignación y completado

Responsable: Matías Araya. Dependencias: D01 (Mi arriendo, de donde salen `id_arriendo` e integrantes) y TI2 C05 (API de tareas, prevista 23/11).
Ficha: `Roomies_Backlog_TI4_Sprint3_v1.0.pdf`, M4S3-D03 (24/11 · 4 h · P0). Contrato: Contrato de microservicios Sprint 3 v2, cap. 6.3, con la decisión **D04 de TI2** (sin borrado, fecha límite ni reapertura; no confundir con la ficha M4S3-D04 de TI4, que está en `d04-revocacion-convivencia.md`).
**No hay nada de tareas desplegado en TI2 todavía** (como ocurría con el chat), así que la ficha se apoya en el contrato v2 y en las fichas S3R-C05/E04.

**Estado: implementado y verificado de forma automatizada y con el mock. Falta el recorrido en teléfono contra la API real (C05); la ficha NO debe pasar a Finalizado hasta completar la sección 4.**

## 1. Qué espera la app de la API (contrato v2, 6.3 + D04)

| Ruta | Uso en la app |
| --- | --- |
| `GET /api/arriendos/{id}/tareas?limite=&estado=&cursor=` | Lista paginada `{items, siguiente_cursor}`; `estado` solo si el filtro no es «Todas»; el cursor se reinicia al cambiar de filtro |
| `POST /api/arriendos/{id}/tareas` | `{titulo (1-120), descripcion? (≤1000), id_asignado?}`; responde la tarea (201; un 200 también se acepta) |
| `PATCH /api/tareas/{id}` | **Solo** `{id_asignado}`: asigna o reasigna (también una tarea que quedó sin asignar tras un retiro) |
| `PATCH /api/tareas/{id}/estado` | **Solo** `{estado: "Completada"}`; únicamente el asignado activo; no se reabre |
| `GET` del perfil propio | Solo para conocer `id_usuario` y saber cuáles tareas son mías (igual que el chat) |

Tarea (respuesta): `id_tarea`, `id_arriendo`, `titulo`, `descripcion|null`, `id_asignado|null`, `estado` (`Pendiente` \| `Completada`); `id_creador` y `fecha_creacion` son opcionales para el móvil (no deciden permisos), pero si llegan con tipo incorrecto la respuesta se rechaza.

Decisiones de la app:
- **Quién completa:** el botón «Marcar como completada» solo aparece si `id_asignado` = mi `id_usuario`; el servidor lo vuelve a exigir. Si el perfil no trae `id_usuario`, se usa el integrante marcado `es_yo` (de D01); si tampoco, no se ofrece completar y se avisa.
- **403 ambiguo:** al completar, un 403 puede ser «no eres el asignado» o «ya no eres integrante», y el cliente HTTP no lee el código del cuerpo. La app muestra «Solo quien tiene asignada la tarea puede completarla» y **relee la lista**: si la lista también da 403, se pierde el acceso y se borran las tareas de memoria; si no, la lista se queda con la asignación real. Lo mismo vale para crear y asignar.
- **Pérdida de acceso:** 403 (o 404 con la lista ya abierta) en cualquier lectura borra tareas y usuario de la memoria («Ya no tienes acceso a estas tareas»). Contrato 1.4: un arriendo ajeno o ya retirado es 403, no 404.
- **Doble envío:** no hay `Idempotency-Key` porque el cliente HTTP actual no envía cabeceras propias; el formulario se bloquea mientras la creación está en curso y no hay reintentos automáticos. **Limitación:** si se pierde la respuesta de un POST que sí se guardó, reintentar manualmente crea una tarea duplicada.
- **Orden:** la API no define el orden; la app muestra pendientes primero y luego por `id_tarea` ascendente.
- **Integrantes:** nombres y fotos salen de la lista de D01. Si `/integrantes` aún no existe (404), no se inventan nombres («Integrante») y no se ofrece asignar ni reasignar.
- **Sin lo que el contrato no tiene:** no hay borrar, editar, fecha límite ni reabrir. El formulario de demostración (`NuevaTareaSheet`, con fecha) y la ruta `/convivencia/tareas` del dashboard demo **no se tocan**; La ruta de la ficha, `src/app/convivencia/tareas.tsx`, muestra las tareas reales (y la demostración solo con `EXPO_PUBLIC_CONVIVENCIA_DEMO=1`, igual que `/arriendo`); la demo quedó en `components/convivencia/TareasDemo.tsx`. Usa el encabezado nativo «Tareas de convivencia». El formulario nuevo conserva el aspecto del formulario visual existente, pero es otro componente porque los campos del contrato son distintos (sin fecha; asignado opcional; resultado asíncrono).
- **Releer tras mutación (ficha):** después de crear, asignar o completar, la app aplica la respuesta de la API y relee la primera página en silencio; si esa relectura falla, no pisa lo ya aplicado ni muestra aviso.

## 2. Qué se verificó (automatizado)

| Comprobación | Resultado |
| --- | --- |
| `npm run test:tareas` | 48 pruebas, 0 fallos |
| `test:http`, `test:perfil`, `test:publicaciones`, `test:convivencia`, `test:arriendos`, `test:chat` (regresión) | 23 + 19 + 6 + 11 + 64 + 44, 0 fallos |
| `npx tsc --noEmit` (TypeScript 6.0.3) | Sin errores |
| `npx expo lint` | **No ejecutado** por quien preparó este parche (el resolvedor nativo de ESLint no corre en su entorno); las reglas que no dependen del resolvedor no dieron avisos. **Correrlo localmente** |
| Servicio y controlador reales contra el mock | Lista paginada, filtro, completar (propia/ajena), crear, 422 y retiro: comportamiento esperado |

Las pruebas cubren: forma de cada petición (ruta, método, cuerpo exacto), respuestas inválidas, páginas con repetidos, cursor con otro filtro, doble envío, respuesta tardía tras cambiar de filtro/cuenta, pérdida de acceso con una operación en vuelo, 403 ambiguo, 409/404/422 y la pantalla (quién ve cada botón, ausencia de acciones fuera del contrato).

## 3. Ensayo con el mock (no acredita nada)

1. `npm run mock:arriendos`; en `.env.local`, `EXPO_PUBLIC_API_URL` apuntando al mock (`http://localhost:8787` en navegador, o la IP del PC en teléfono) y `EXPO_PUBLIC_CONTRATO_PERFIL` vacío. Reiniciar con `npx expo start -c`.
2. Abrir `http://<host>:8787/__tareas/tareas` (activa el arriendo 7 con tu usuario simulado, id 7, y reinicia las tareas). Entrar con una cuenta real → Chat → Arriendo → «Organización de la casa» (ruta `/convivencia/tareas`).

| Escenario (`/__tareas/<nombre>`) | Qué debes ver |
| --- | --- |
| `tareas` | 4 pendientes y 2 completadas; «Marcar como completada» solo en «Aseo de la cocina» (la tuya); completar la de Camila no está ofrecido; Reasignar/Asignar en las pendientes |
| `tareas-vacio` | «Todavía no hay tareas. Crea la primera…»; crear una la muestra |
| `tareas-paginas` | 20 por página; «Cargar más tareas» hasta 55; el filtro Pendientes/Completadas reinicia la lista |
| `tareas-retirado` | «Ya no tienes acceso a estas tareas» y nada en pantalla |
| `tareas-retiro-al-completar` | Lista normal; al completar, pasa a «Ya no tienes acceso…» y se borran las tareas |
| `tareas-falla-crear` | Crear muestra «No pudimos crear la tarea…» con lo escrito intacto; reintentar duplica la tarea (limitación conocida) |
| `tareas-lento` | La lista tarda 6 s: cambiar de filtro o salir descarta la respuesta tardía |

## 4. Recorrido de cierre contra la API real (pendiente de C05)

Registrar: SHA móvil `____` · SHA backend `____` · fecha `____` · dispositivo `____` · URL del Gateway `____`.

| # | Caso (evidencia exigida) | Pasos | Esperado | Resultado | Evidencia |
| --- | --- | --- | --- | --- | --- |
| 1 | Crear y asignar | Crear desde el móvil con título, descripción y asignado | Aparece Pendiente con el asignado; se ve en la web tras actualizar | ☐ | |
| 2 | Completar solo el asignado | Cuenta A (asignada) completa; cuenta B intenta | A: Completada y persiste tras cerrar y abrir; B: no ve el botón y por API recibe 403 | ☐ | |
| 3 | Tarea creada en web, completada en el móvil | Crear/asignar en la web (E04), completar en el celular físico | Estado Completada en ambos | ☐ | |
| 4 | Reasignar | Reasignar una pendiente a otro integrante | La nueva persona ve «Marcar como completada» | ☐ | |
| 5 | Retiro | El dueño retira a un integrante con tareas pendientes | La cuenta retirada ve «Ya no tienes acceso»; sus pendientes quedan «Sin asignar» y se pueden reasignar; las completadas no cambian | ☐ | |
| 6 | Más de dos páginas | Arriendo con más de 40 tareas | Tres páginas, sin repetidos; el filtro reinicia | ☐ | |
| 7 | Sin reapertura | Intentar `PATCH …/estado` con `Pendiente` | 422; sigue Completada | ☐ | |
| 8 | PATCH general | `PATCH /api/tareas/{id}` con otro campo (`titulo`, `estado`) | 422 | ☐ | |
| 9 | Dueño y admin | Dueño del aviso / admin no integrante abren las tareas | 403 | ☐ | |
| 10 | Sin secretos | Revisar logs y capturas | Sin JWT ni cabeceras | ☐ | |

Adjuntar JSON sanitizados de `GET /api/arriendos/{id}/tareas`, del `POST` y de ambos `PATCH`.

## 5. Limitaciones conocidas
- Sin `Idempotency-Key` en el POST (ver arriba). Si TI2 lo exige o se quiere evitar el duplicado, hay que agregar un parámetro `cabeceras` al cliente HTTP (A07, otra ficha).
- No se puede «des-asignar» (el contrato solo define asignar/reasignar a un integrante).
- Los demás integrantes se ven por su nombre solo cuando `/integrantes` existe (F01/D01).
