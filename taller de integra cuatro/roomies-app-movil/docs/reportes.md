# Reportes móviles · SCRUM-128

Comparación del 01/12/2026 con SRS 1.4, pág. 15, contrato Sprint 3 v2 y v2 editado, §7.1 pág. 22, ficha TI4 A04, pág. 9, y código TI2 integrado en `main` (90707ea).

## Recorrido disponible

- Perfil → Mis reportes. Consulta al enfocar, filtro de estado, actualización manual y carga por cursor.
- Detalle de publicación → Reportar publicación.
- El detalle de esta rama aún consulta publicacionesMock. Ese acceso marca demostracion=1 y deshabilita el envío para evitar usar IDs ficticios contra la API. Al integrar el detalle real, retirar ese parámetro y probar con un aviso ajeno real.
- El formulario admite un usuario mediante la ruta /reportes/crear?idUsuario=ID. El acceso desde integrantes se conectará al integrar la pantalla real de D01 con su ID de negocio.
- POST /api/reportes envía exactamente un objetivo, categoría y descripción recortada de 1–1000 caracteres.
- GET /api/reportes/mios usa limite=20 y cursor opaco. Cada página recibida se filtra por estado y tipo seleccionados. Si quedan páginas por consultar, una página sin coincidencias permite continuar la búsqueda.
- El backend comprueba correo, autoría y relación previa. Los HTTP 403, 404 y 503 producen error.
- La sesión protege ambas pantallas. El componente se reinicia al cambiar de identidad y descarta resultados anteriores.
- La descripción se conserva ante rechazo. El mismo contenido reintentado dentro del formulario conserva Idempotency-Key.
- La clave se conserva durante la vida del formulario. Tras abandonar la pantalla o reiniciar la app, revisar Mis reportes antes de reenviar un caso cuyo resultado quedó incierto.

## Diferencias verificadas y decisión móvil

| Tema | Fuentes | Decisión para A04 |
| --- | --- | --- |
| Objetivo del POST | Ambos PDF dicen `id_usuario_objetivo` o `id_publicacion_objetivo`. SCRUM-95 (0de3b10) recibe `id_usuario_reportado` o `id_publicacion_reportada` y rechaza campos extra. SCRUM-113 (3a03e9a) usa esos mismos nombres. | El formulario prepara exactamente un objetivo. Al enviar se traduce una sola vez al nombre de TI2. Acordar con TI2 qué nombre conservar en el contrato público. |
| Descripción | FR-99 la define opcional. El contrato hace explícita la excepción de Sprint 3, A04 y el servicio exigen de 1 a 1000 caracteres. | Obligatoria en móvil. |
| Categoría | §7.1 restringe el alta a tres categorías. TI2 acepta texto entre 1 y 80 caracteres. | El formulario ofrece las tres categorías del contrato. La consulta admite categorías históricas válidas del servicio. |
| Mis reportes | §7.1 especifica filtros por estado y objetivo. El servicio propio solo recibe límite y cursor. La bandeja administrativa sí filtra en servidor. | Se aplican los filtros también a cada página recibida y se conserva el cursor hasta agotar la consulta. TI2 tiene pendiente filtrar antes de paginar para cumplir §7.1. |
| Alta y privacidad | TI2 devuelve 201 con ID, tipo, objetivo, categoría, descripción, estado y fecha. SCRUM-96 (3ce4cd6) y SCRUM-114 (0478f00) gestionan la revisión y su bitácora. | Confirmar 201 y coincidencia con el objetivo y texto enviados. Mostrar solo datos públicos. Actualizar desde Mis reportes tras la decisión web. |

El §1.4 usa códigos como `sin_permiso` y `dependencia_no_disponible`. El servicio de TI2 devuelve, por ejemplo, `PROHIBIDO` y `DEPENDENCIA_NO_DISPONIBLE`. A04 mantiene mensajes locales basados en el estado HTTP. Coordinar el vocabulario público con TI2.

SCRUM-113 añadió el reenvío de Idempotency-Key y la migración 003 de deduplicación. SCRUM-116 registró una prueba integrada local con 43 reportes.

La captura de Expo Web muestra un 503. El 01/12 se reprodujo con un GET sin credenciales al Gateway de Render en `/api/reportes/mios?limite=1`: HTTP 503 y `{"detail":"Servicio no configurado."}`. En el Gateway de main, la ausencia de un destino para esa ruta produce exactamente esa respuesta. TI2 debe comprobar `REPORTES_UPSTREAM_URL` en el despliegue del Gateway, la salud del servicio de Reportes y la versión desplegada. Tras configurarlo, verificar con una sesión de prueba que el GET devuelve 200 con `items` y `siguiente_cursor`.

## Prueba de publicaciones en TEST · 02/12/2026

La rama local `codex/integracion-local-reportes-publicaciones` (commit `058cc2f`) combina SCRUM-128 con el detalle real de SCRUM-131. Desde Expo Go se envió el reporte #3 y apareció en Mis reportes como Pendiente. El reporte #2, creado desde el navegador, pasó de Pendiente a En revisión y luego a Resuelto mediante la API administrativa. Al actualizar en el teléfono, el #2 mostró cada nuevo estado y el #3 siguió pendiente.

En la rama del PR #93 queda pendiente integrar el detalle real y verificar el envío desde esa versión. La prueba del panel web administrativo queda pendiente. Se pospone el acceso «Reportar integrante» y su prueba con dos cuentas que comparten arriendo.

## Verificación de cierre pendiente

1. En Expo Go abrir un aviso, elegir categoría, comprobar descripción vacía y mayor de 1000 caracteres.
2. Interrumpir o rechazar un envío y comprobar que conserva el texto.
3. Crear un reporte de aviso ajeno y otro de integrante con relación válida.
4. Reintentar el mismo POST con igual clave y comprobar un único reporte.
5. Probar rechazo de aviso propio, usuario sin relación y datos inválidos.
6. Cargar dos páginas y cambiar de cuenta. Ninguna fila anterior debe aparecer.
7. Resolver el reporte desde web y actualizar Mis reportes para ver su nuevo estado.
8. Confirmar que las respuestas públicas de TI2 tampoco contienen nota interna.

Pruebas locales mediante npm run test:reportes, npm run test:http, TypeScript y lint.
Las pruebas usan respuestas controladas. La integración y persistencia real requieren el backend desplegado.
