# SCRUM-104 · Candidato preliminar

El árbol de trabajo reconcilia `dev-web` en `1948d7bd11592301c484c4f064b18f9616f9194d` y `main` en `90707ea88afdad82d983ea88675e352f207ac033`. La reconciliación y su regresión focalizada están verificadas localmente. El merge sigue abierto y la aceptación desplegada está pendiente. El manifiesto se fija cuando exista un commit y se comprueben sus artefactos.

## Cambios

- Listado conserva autenticación JWT interna, ledger de ocupación, proyección de arriendo, recuperación y outboxes. El motivo de postulación es opcional para web y Expo. El POST legado sigue admitido y las lecturas conservan el control por postulante o dueño. Hacer obligatorio el motivo requiere una decisión de producto y coordinar las versiones de Next, Expo y backend.
- El tope de 10.000.000 CLP se aplica en SQL y en mutaciones y filtros de los clientes. El preflight identifica filas incompatibles. Resolver cada fila con el responsable antes del corte, conservando evidencia del ajuste.
- El origen del aviso se conserva al editar. Omitir tipo y categoría mantiene los valores existentes. Un intento de cambio devuelve 409 antes de preparar una operación de imágenes.
- El borrado físico queda pendiente de confirmación de producto y de la política de retención. Se conserva su implementación local, se mantienen cerradas las rutas públicas y se mantienen los permisos SQL vigentes. El cierre de avisos permanece disponible.
- Los avisos Compartida/busco dirigen el contacto a Match. La postulación sigue reservada a avisos de otro Arrendador. Next conserva las mejoras de cuenta, perfil, navegación y chat de SCRUM-116.
- El adaptador de archivos y la ruta de imágenes locales requieren modo desechable explícito. Kubero usa Supabase Storage para publicaciones. El journal conserva la protección de referencias activas y la deduplicación existente. Al reemplazar una imagen se encola el objeto solo si el bucket, el propietario registrado y el prefijo de la ruta coinciden. Las referencias ambiguas se excluyen de la limpieza automática.
- WEB112 prepara 16 cuentas sintéticas y reinicia Convivencia entre procesos. Los diagnósticos del recorrido indican método, ruta y estado HTTP.

## Orden private-v1

1. Cotejar la cadena histórica 030–034, sus huellas y ACL con el destino. La base desplegada se verifica y se preserva.
2. Revisar los precios mediante [el preflight de Listado](../../backend/deploy/kubero/scrum-104-listado-preflight.sql). La consulta es de solo lectura. Conservar el resultado sanitizado dentro de la evidencia de la ventana.
3. Con ingreso y emisores detenidos, aplicar `005_ocupacion_evento.sql`, `004_publication_price_limit.sql`, `005_postulation_applicant_motive.sql` y `006_postulation_applicant_motive_acl.sql`, en ese orden y en una ventana con el tráfico detenido. Aplicar también `008_b05_reentrega.up.sql` de Convivencia antes de reiniciar emisores.
4. Verificar huellas, ACL y RLS con roles dedicados. `motivo_postulante` concede SELECT e INSERT al rol de Listado. Comprobar RETURNING, el valor previo vacío y la denegación de UPDATE, DELETE y acceso por otros roles.

## Artefactos, variables y ventana

Reconstruir Auth/Users, Listado, Convivencia, Reportes y Match desde la revisión integrada. Incluir el Gateway si promueve los cambios de dev-web y documentar Next y Expo con sus propias referencias. Registrar etiquetas por SHA, digests, revisión OCI y revisión efectiva de cada réplica.

Custodiar `ROOMIES_SUPABASE_STORAGE_KEY` en los servicios autorizados y `LISTADO_CONVIVENCIA_JWT_KEY`, `CONVIVENCIA_LISTADO_JWT_KEY` y `CONVIVENCIA_CURSOR_SECRET` según [SCRUM-103](../SCRUM-103.md). Preservar TLS, CA, DSN por rol, BOOT y PVC. En Next usar `FASTAPI_ORIGIN`, `WEB_AUTH_FASTAPI_ORIGIN`, `WEB_AUTH_ORIGIN`, `WEB_AUTH_PROVIDER`, `WEB_PROFILE_CONTRACT`, `WEB_SUPABASE_ORIGIN`, `WEB_SUPABASE_PUBLISHABLE_KEY` y `WEB_AUTH_RECOVERY_SECRET` como se acordó para el host. Expo requiere `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL` y una clave publishable/`anon` en `EXPO_PUBLIC_SUPABASE_KEY`.

Antes del corte, validar inventario, acceso a imágenes, pausa de ingreso y emisores, y restauración aislada del respaldo. Coordinar la rotación de credenciales previamente expuestas con sus consumidores y custodios. Arrancar Auth primero con la política vigente del worker de fotos. Coordinar Listado y Convivencia, verificar JWT en ambos sentidos y luego actualizar Reportes y Match. Reabrir tras verificar permisos, incorporación, proyección y reentrega. Ejecutar el recorrido público y autenticado con datos ficticios de Temuco en Next publicado y Expo físico.

Si falla un control, mantener la pausa y recuperar los digests y configuraciones anteriores de forma coordinada. Conservar migraciones aditivas y datos durables. Revisar outboxes, estado de consumidores y controles de referencia antes de reabrir. El cambio de secreto de cursor invalida cursores previos. Si vuelve una imagen cuyo contrato admite precios superiores a 10.000.000 CLP, conservar la pausa de escrituras incompatibles hasta verificar la combinación con el CHECK actual o autorizar explícitamente su reversión. La reversión de imágenes por sí sola conserva el CHECK.

## Matriz de aceptación

| Control | Condición de aprobación |
|---|---|
| Integración | Regresiones de servicios, clientes y C03/E05/WEB112/WEB114/E06 en verde sobre el mismo árbol |
| SQL | Instalación y upgrade privado, ACL y RLS, preflight de precios y migraciones verificadas en 17.6 |
| B04/A06/C06/D06 | Cotejo de entorno efectivo, seguridad, concurrencia y recorrido web publicado |
| E06 | Acta física TI4 con persona responsable, dispositivo y build, contra el mismo Gateway que Next |
| F03 | Acordar UUID y respuesta pública de replay, responsable vacío y ubicación de auditoría. Se conserva SCRUM-122 con B05 |
| Publicación | Manifiesto con SHA final, digests efectivos, hash de migraciones, resultados y rollback comprobado |

Los comandos y resultados de regresión se consignan en el manifiesto preliminar. El [registro durable de E06 local](../evidence/E06/SCRUM-104-local.json) conserva las 11 comprobaciones de Fase 3. El manifiesto registra por separado la regresión focalizada de Fase 5. Los ensayos de navegador y los de puertos simulados acreditan únicamente el alcance ejecutado.


## Coordinación pendiente

- Gabriel y TI4 deben identificar responsable, build, dispositivo y evidencia física de Expo en el mismo Gateway que Next.
- El responsable de Next debe confirmar el host y el build versionado. Cristoper debe coordinar la pausa de ingreso y emisores, la verificación del respaldo y la custodia de los materiales de rollback.
- El responsable de F03 debe confirmar UUID y replay públicos, responsable vacío y ubicación de auditoría. Para exponer el borrado físico se necesita una decisión independiente de producto sobre retención, ocupación y referencias históricas.

## Reproducción local

- Desde `roomies-web`, ejecutar `python tests/integration/run_c03.py --web --reports` y `python tests/integration/run_c03.py --departures` con PostgreSQL efímero. El primero incluye WEB112 y WEB114. Para repetir solo el recorrido web, usar `python tests/integration/run_c03.py --web-only --reports`.
- Ejecutar `python backend/local_stack/run_e06.py --output <directorio-externo> --browser-executable <navegador>`. El resultado se registra por verificación. Las capturas E05 se guardan en el directorio aislado de prueba, o en un destino explícito con `E05_EVIDENCE_DIR`.
- En Next, ejecutar `npm run typecheck`, `npm run lint`, `npm test`, `npm run build:isolated` y `npm run build`. Los ensayos que requieren Playwright usan `REPORTS_PLAYWRIGHT_PATH` y `REPORTS_BROWSER_PATH`.
- En Expo, ejecutar `node node_modules/typescript/bin/tsc --noEmit`, `npm run lint` y `npm test` con las versiones del lockfile. Para el ensayo local, deshabilitar dotenv con `EXPO_NO_DOTENV=1`.
- Los verificadores estáticos de procedencia para Convivencia leen el blob de la revisión registrada por el manifiesto mediante `git show`. Se necesita esa revisión local para reproducir la verificación.
