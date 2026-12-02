# SCRUM-104 · Candidato preliminar

El PR #90 integró el candidato anterior en `dev-web` como `80a61729330ef8076d236fa5f68fc3cd23be402e`. La Fase 9 prepara una corrección SQL posterior. El SHA integrado de la corrección y sus artefactos quedan pendientes.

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
3. Con ingreso y emisores detenidos, aplicar `005_ocupacion_evento.sql`, `004_publication_price_limit.sql`, `005_postulation_applicant_motive.sql` y `006_postulation_applicant_motive_acl.sql`, en ese orden y en una ventana con el tráfico detenido. Aplicar después `008_b05_reentrega.up.sql` y `private-v1/009_retiro_rls.up.sql` de Convivencia antes de reiniciar emisores. Si las cinco migraciones anteriores ya están acreditadas en el destino, aplicar únicamente 009 tras verificar sus precondiciones.
4. Verificar huellas, ACL y RLS con roles dedicados. `motivo_postulante` concede SELECT e INSERT al rol de Listado. Comprobar RETURNING, el valor previo vacío y la denegación de UPDATE, DELETE y acceso por otros roles.

## Corrección RLS de Convivencia · Fase 9

La política `runtime_update` de 053 permite localizar pertenencias activas con bloqueo, pero rechaza cualquier fila resultante con `WITH CHECK (false)`. Bajo `sql_convivencia_mensajeria` el retiro fallaba con SQLSTATE `42501`. La migración [009 up](../../backend/services/convivencia-mensajeria-service/migrations/private-v1/009_retiro_rls.up.sql) conserva `USING (estado = 'Activa')` y solo admite como resultado una pertenencia inactiva con `terminada_en` informada.

Ejecutar 009 con el rol de migraciones autorizado, con ingreso y emisores pausados y `ON_ERROR_STOP=1`. La transacción exige RLS activo, rol dedicado sin bypass ni membresías, política 053 e inventario completo de políticas, permisos efectivos por columna y triggers y restricciones históricos. Una discrepancia o un bloqueo superior al plazo de 5 segundos cancela la instalación. El SQL queda en `migrations/private-v1/`, fuera de la secuencia automática de instalaciones desechables. El runner E05 instala explícitamente el fragmento de pertenencia de 053 y comprueba 009 antes de iniciar los servicios.

Para revertir, mantener pausados los retiros y ejecutar [009 down](../../backend/services/convivencia-mensajeria-service/migrations/private-v1/009_retiro_rls.down.sql) con el mismo rol y control de errores. Restaura `WITH CHECK (false)`, por lo que se vuelven a rechazar retiros nuevos. Conserva las pertenencias ya terminadas, las marcas temporales, la auditoría, los outboxes, las ACL y el propietario. La reaplicación se verificó localmente.

| Evidencia | Resultado |
|---|---|
| SQL en copia aislada del PostgreSQL 17.6 histórico | Con el rol dedicado pasaron `FOR UPDATE` y `FOR SHARE`. El cambio falló con `42501` antes y terminó con `00000` después. La desasignación se ejecutó. La reapertura afectó cero filas y la escritura de columna ajena y el rol cruzado recibieron `42501`. El rollback y la reaplicación conservaron los registros y metadatos comprobados. |
| HTTP E05 con PostgreSQL 18.1 desechable | Cuatro servicios reales en loopback con identidad externa y almacenamiento simulados. Pasaron retiro parcial y último retiro, marca temporal, versiones de ocupación, autorización, revocación de chat y tareas, Listado, notificación en Auth, concurrencia y recuperación sin duplicados. |
| Regresión de Convivencia en PostgreSQL 18.1 | 137 aprobadas con rol dedicado, SQL real y puertos externos simulados. Cubre incorporación, capacidad, chat, tareas, retiro y expulsión. |
| Procedencia | Se cotejaron los SHA-256 LF de los cinco SQL previos. El ensayo 17.6 clonó la restauración que ya contenía el ajuste de precio y los cinco SQL. La Fase 9.1 repitió el ejercicio desde el respaldo preliminar cifrado, como se detalla a continuación. |

### Restauración integral · Fase 9.1

- PostgreSQL 17.6 de origen, base `roomies_scrum101_test`. Respaldo cifrado de 39 328 bytes con SHA-256 `4c91ddd9af2b102ce3f7203dde8dbff04422cdeefe9da6709a8178c369fd6809`. Descifrado interactivo confirmado. TAR gzip nuevo de 39 297 bytes con SHA-256 `a48cd19c327cda09971c0c019cb9603a57d6493e7b54b0f2c1b4f09c3b1fbca4`.
- TAR con `database.dump`, `roles.sql` sin contraseñas y `catalogo.txt`. `pg_restore --list` coincidió exactamente con las 519 líneas del inventario. Roles restaurados antes de `pg_restore --exit-on-error --single-transaction`, con propietarios y ACL preservados. Contenedor nuevo PostgreSQL 17.6 en red `none` y sin puertos publicados.
- Restauración con `WITH CHECK (false)` y publicación 42 como única fila incompatible en el preflight oficial. Ajuste local de 3 000 000 000 a 300 000 CLP bajo bloqueo y precondición de fila única. Segundo preflight sin filas.
- Se cotejaron las seis huellas de ida y la de rollback. Los cuatro SQL de Listado se aplicaron como `scrum101_owner`, `008` como `postgres` en calidad de propietario histórico de `expulsion_outbox`, y `009` (ida, vuelta y reaplicación) como `scrum101_owner`. El runtime de la prueba fue `sql_convivencia_mensajeria`.
- SQL `42501 → 00000 → 42501 → 00000`. Bloqueos, marca temporal, desasignación, denegación de columna ajena y rol cruzado, rechazo de reapertura y conservación de ACL, propietario, RLS y datos durables verificados. La ACL del motivo concedió SELECT e INSERT y denegó UPDATE.
- HTTP E05 en el esquema histórico completo de PostgreSQL 17.6 queda pendiente. El runner inicia su propio clúster nativo e inyecta solo el fragmento 053 sobre una base desechable. Carece de modo para conectar a una restauración existente sin red ni puertos. La evidencia HTTP de Fase 9 sigue correspondiendo a PostgreSQL 18.1.

## Artefactos, variables y ventana

Las seis imágenes publicadas del candidato anterior corresponden a `80a61729330ef8076d236fa5f68fc3cd23be402e`. Ninguna se desplegó. La Fase 9 no publica imágenes. Tras integrar el PR correctivo, fijar el SHA resultante y asociar sus digests y revisión OCI. Reconstruir los artefactos si no puede acreditarse la reutilización con equivalencia de insumos y trazabilidad explícita.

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
