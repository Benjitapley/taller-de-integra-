# SCRUM-100 · Validación de Kubero

## Evidencia disponible

### Pruebas y observaciones del equipo

- **Observado en la auditoría previa.** En el Kubero universitario (`kubero.inf.uct.cl`), equipo `integral_IV_grupo6`, pipeline `roomies`, etapa Production, se vio la aplicación de demostración `server` (Node.js, puerto 3000). Su complemento mostraba PostgreSQL 17.6, `server-postgres:5432` y el contenedor `server-postgres-0`. Los logs mostraban recuperación automática y posterior disponibilidad para conexiones.
- **Validado localmente en SCRUM-100.** `python -m pytest backend/local_stack/test_runtime.py -q` registró **91 pruebas aprobadas**. La suite comprueba la selección de destino, la política TLS del DSN, Supabase Auth, la compatibilidad con `disposable` y `supabase` y el cifrado y descifrado DPAPI de bytes sintéticos. Estas pruebas no abren conexiones SQL ni HTTP. La [evidencia histórica de Convivencia](../contracts/incorporacion.evidencia.md) registra pruebas SQL contra PostgreSQL desechable local, con identidad y Listado simulados.
- **Validado en Kubero.** El ensayo se realizó en el pipeline `roomies`, etapa `test`, separado de la aplicación de demostración en Production. PostgreSQL 17.6 está desplegado en `roomies-db-test2`, con el Service DNS interno `roomies-db-test2-postgres`. La base de ensayo `roomies-db-test2` se creó manualmente. La matriz registra el alcance de la sonda SQL, el respaldo y la restauración, y la respuesta pública del Gateway.

- **Prueba local aprobada el 22 de noviembre de 2026.** Desde un segundo computador, con Python 3.13.1 y pytest 9.1.1, la ejecución de `backend/local_stack/test_runtime.py` registró **91 passed in 2.07s**. Esta repetición conserva el alcance local de la suite descrito arriba; no comprueba conexiones SQL ni HTTP.
- **Prueba HTTP aprobada el 22 de noviembre de 2026.** El Gateway público `https://roomies-gateway-test.inf.uct.cl/health` respondió **HTTP 200**, con `{"status":"ok"}`. Su disponibilidad no demuestra conectividad con los microservicios que todavía no están desplegados.
- **Prueba HTTPS desde Temuco del 24 de noviembre de 2026.** El equipo accedió al [`/health` público del Gateway](https://roomies-gateway-test.inf.uct.cl/health) desde un PC de Temuco y obtuvo `{"status":"ok"}`.
- **Observaciones de Kubero del 22 de noviembre de 2026.** Los registros consultados mostraron arranque correcto de Uvicorn, `Application startup complete` y escucha en `0.0.0.0:8000`, sin errores visibles en ese alcance. PostgreSQL 17.6 continúa disponible en `roomies-db-test2-postgres:5432`. El registro de `public.prueba_persistencia_scrum100` sigue existiendo con `id=1` y `mensaje='Roomies SCRUM-100'`.
- **Configuración y límites de la evidencia de persistencia del 22 de noviembre de 2026.** `SHOW data_directory` confirmó `/var/lib/postgresql/data/pgdata`. La plantilla `KuberoApp` de `roomies-db-test2` declara el complemento `KuberoAddonPostgres`, PostgreSQL 17.6, una réplica y `persistence.enabled: true`, con volumen solicitado de 8 GiB. Son observaciones de configuración, no una prueba de recuperación del dato tras reinicio o reemplazo del Pod. `pg_postmaster_start_time()` devolvió `2026-11-20 23:52:48.641337+00`; este dato no prueba por sí solo que haya existido un reinicio después de insertar el registro.
- **Limitaciones operativas observadas el 22 de noviembre de 2026.** La sección Eventos de Kubero no mostró eventos disponibles; la interfaz informa una retención predeterminada aproximada de una hora. El contenedor administrativo no dispone de `kubectl`. La opción «Reiniciar» de la aplicación no permite determinar si también reinicia el Pod de PostgreSQL, por lo que no se utilizó. El equipo no realizó un reinicio o reemplazo controlado del Pod PostgreSQL en esa fecha.
- **Prueba TLS pendiente al 22 de noviembre de 2026.** El equipo observó `ssl=off` en PostgreSQL. La conexión del runtime en modo `kubero` con TLS verificado quedó bloqueada.

- **Validación real confirmada por el equipo el 23 de noviembre de 2026.** En Kubero TEST se desplegó `roomies-match-test` con la imagen `ghcr.io/cparra2007/roomies-match-conexion:sha-72e4bd6`, correspondiente al commit `72e4bd6`. FastAPI funciona y el Pod figura listo, `1/1`. Desde su contenedor se ejecutó `PostgresConnections().connect()`, que utiliza el validador compartido `database_url()`, y consultas SQL reales de solo lectura. La salida confirmada fue:

  ```text
  current_user: sql_match_conexion
  current_database: roomies-db-test2
  inet_server_port: 5432
  ssl: False
  OK: conexion TEST sin TLS verificada.
  ```

  El destino interno es `roomies-db-test2-postgres:5432`; PostgreSQL mantiene `ssl=off`. El equipo aprobó la excepción sin TLS exclusivamente para Kubero TEST. Esto acredita conexión desde Match con el rol esperado y sesión sin cifrado, no validación TLS, privilegios efectivos sobre tablas ni recorrido HTTP de negocio. Esta actualización registra la evidencia aportada por el equipo; no realizó consultas remotas adicionales.

SCRUM-100 sigue en curso. La migración de datos históricos de S3R-B03 queda pendiente de ejecución y comparación antes/después, como dependencia separada del cierre de B02.

### Respaldo y restauración en TEST · 24 de noviembre de 2026

En PostgreSQL 17.6, se respaldó la base `roomies-db-test2` con `pg_dump -Fc`. El archivo `/tmp/roomies-scrum100-backup.dump`, de aproximadamente 2,2 KB, quedó temporalmente dentro del contenedor administrador. El listado de `pg_restore --list` confirmó entradas para la tabla `public.prueba_persistencia_scrum100`, sus datos, su clave primaria y su ACL.

`pg_restore` terminó sin errores visibles en la base de recuperación independiente `roomies_restore_scrum100_24nov`. La base restaurada devolvió `1 | Roomies SCRUM-100`. Una consulta posterior a la base original devolvió el mismo registro, lo que confirma que el dato de ensayo se conservó en el origen.

El ensayo del equipo comprobó la recuperación del registro desde su respaldo. Sigue pendiente disponer de una copia externa duradera y verificar los permisos efectivos en la base restaurada. El YAML del complemento declara persistencia habilitada, 8 GiB y modo de acceso `ReadWriteOnce`. Durante la restauración del equipo, PostgreSQL siguió en funcionamiento y el PVC quedó sin inspección directa.

### Permisos SQL de Match en TEST

Las comprobaciones del rol `sql_match_conexion` en Kubero TEST confirmaron estos resultados:

| Alcance | Resultado |
|---|---|
| Atributos del rol | `LOGIN` permitido. `SUPERUSER`, `CREATEDB`, `CREATEROLE` y `REPLICATION` desactivados. |
| Base `roomies-db-test2` | `CONNECT` permitido y `CREATE` denegado. |
| Esquema `public` | `USAGE` permitido y `CREATE` denegado. |
| Tabla `public.prueba_persistencia_scrum100` | `SELECT` e `INSERT` denegados. |
| Membresías | La consulta a `pg_auth_members` devolvió 0 membresías directas. |

El aislamiento entre todos los dominios sigue pendiente. Para comprobar el acceso a tablas propias y la denegación de acceso cruzado, primero deben migrarse las tablas de cada dominio y configurarse sus roles respectivos.

### Comprobaciones reportadas por el ayudante de Kubero · 24 de noviembre de 2026

- **Volumen y reinicio.** El ayudante confirmó que el complemento PostgreSQL de `roomies-db-test2` usa almacenamiento persistente de 8 GiB. Informó que realizó un reinicio controlado del Pod PostgreSQL y que la base volvió a utilizar el mismo volumen y conservó el registro de `public.prueba_persistencia_scrum100`. La evidencia recibida es su reporte. Para acreditar por separado un reemplazo del Pod y la continuidad del volumen a nivel de Kubernetes, faltan los identificadores y mediciones de antes y después.
- **Match.** El ayudante informó que comprobó que Match seguía funcionando después del reinicio. La verificación comunicada aporta evidencia de continuidad de Match. Para reproducirla quedan por registrar la operación y su respuesta.
- **Respaldo previo.** El ayudante generó `roomies-db-test2.dump` con `pg_dump` en formato custom antes del reinicio. La restauración comprobada por el equipo corresponde al respaldo independiente de la sección anterior. Para el archivo del ayudante quedan por verificar la custodia duradera y su restauración.
- **TLS y red.** El ayudante confirmó que la instalación universitaria de Kubero actualmente no permite habilitar TLS en PostgreSQL del complemento. Indicó que la base es interna del clúster, sin acceso desde internet, y que la plataforma administra el aislamiento de red entre proyectos. Esta información describe el alcance de la red reportado por soporte. La conexión SQL de Match en TEST sigue amparada por la excepción sin TLS ya documentada.

## Topología A · FastAPI y PostgreSQL en Kubero

```text
Next.js / Expo ── HTTPS ──> Gateway público en Kubero
Next.js / Expo ── HTTPS ──> Supabase Auth (identidad y sesiones)
Gateway ── red privada ──> Auth/Users, Listado, Match, Convivencia, Reportes
Servicios ── HTTPS ──> Supabase Auth (Auth y JWKS según operación)
Servicios ── red privada + TLS verificado ──> PostgreSQL de negocio en Kubero
```

El Gateway concentra el ingreso público de la API. Los servicios y PostgreSQL quedan sin ingreso público. Cada dominio usa un rol de ejecución propio y accede a otros dominios por API privada. El rol de migraciones se administra aparte. Para un despliegue nuevo se recomienda `private-v1` con esquemas por dominio. `haycupo-v1` corresponde al layout heredado y requiere un plan explícito de compatibilidad.

### Alternativa B · FastAPI temporalmente en otro host autorizado

Si el equipo autoriza otro host para los procesos FastAPI, PostgreSQL de negocio permanece en Kubero, tal como exige el contrato de Sprint 3. El host temporal debe alcanzar la base por una red privada o una ruta restringida a los procesos autorizados, con DNS accesible desde ese host y TLS verificado. El Gateway mantiene el ingreso HTTPS y Supabase Auth sigue a cargo de la identidad.

Si Kubero carece de DNS compatible, TLS verificable, almacenamiento persistente o capacidad de recuperación, registrar qué requisito queda bloqueado y la evidencia. El equipo debe decidir con la administración universitaria si se habilita la capacidad faltante o se aplaza el despliegue hasta poder operar PostgreSQL con seguridad en Kubero.

### Topología desplegada y prevista en TEST

El inventario corresponde al pipeline `roomies`, etapa `test`, con evidencia disponible al 24 de noviembre de 2026.

| Componente | Destino o acceso | Estado y evidencia |
|---|---|---|
| Gateway | Ingreso HTTPS público de `roomies-gateway-test`. | **Desplegado.** El equipo comprobó `/health`, incluida la respuesta desde un PC de Temuco. SCRUM-102 registró la etiqueta configurada `sha-1267d9e`, el bloqueo de rutas internas y el rechazo sin sesión por HTTPS público en rutas de los cinco servicios. Queda pendiente el `imageID` efectivo. |
| Match/Conexión | `roomies-match-test` en Kubero. Conexión interna al servicio PostgreSQL por TCP `5432`. | **Desplegado.** Imagen `sha-72e4bd6`. El equipo comprobó la conexión SQL con el rol limitado y la excepción TEST. El ayudante informó que Match seguía funcionando tras el reinicio. El recorrido HTTP de negocio queda pendiente. |
| PostgreSQL | PostgreSQL 17.6 en `roomies-db-test2`, con DNS interno `roomies-db-test2-postgres`. | **Desplegado.** El equipo comprobó acceso SQL y restauración de un dato de ensayo. El ayudante confirmó el volumen persistente de 8 GiB y la conservación del dato tras reinicio. El complemento carece de TLS según su informe. Destino del ensayo de Match con la excepción TEST. |
| PostgreSQL histórico de SCRUM-101 | PostgreSQL 17.6 en `roomies-pg-tls-test-kuberoapp:80`, base `roomies_scrum101_test`, con TLS. | **Migrado y verificado.** Se reconciliaron 396 filas. Sigue pendiente comprobar si algún servicio de SCRUM-102 usa esta base y con qué rol. [Evidencia de la carga](../../migration-proposals/SCRUM-101/kubero-historical-runbook.md#resultado-en-kubero-test). |
| Auth/Users | Service privado de `roomies-auth-users-test`. | **Desplegado con la imagen existente de Benja.** SCRUM-102 comprobó conectividad privada y enrutamiento desde el Gateway local hasta el rechazo sin sesión. |
| Listado/Applications | Service privado de `roomies-listado-test`. | **Observado en TEST.** Salud directa y rechazo sin sesión directo y vía Gateway local. |
| Convivencia/Mensajería | Service privado de `roomies-convivencia-test`. | **Observado en TEST.** Salud directa y rechazo sin sesión directo y vía Gateway local. |
| Reportes | Service privado de `roomies-reportes-test`. | **Observado en TEST.** Salud directa y rechazo sin sesión directo y vía Gateway local. |
| Supabase Auth, Next.js y Expo | Supabase Auth como proveedor externo de identidad. Next.js y Expo como clientes del Gateway HTTPS. | **Integración prevista.** Sigue pendiente la prueba del recorrido integrado de identidad y negocio en TEST. |

### Responsabilidades operativas por etapa

El ayudante realizó el reinicio puntual y aportó evidencia de infraestructura. Según su reporte, la plataforma administra el aislamiento de red entre proyectos. Las asignaciones operativas quedan por confirmar.

| Etapa | Trabajo operativo | Responsable |
|---|---|---|
| TEST | Coordinar la validación de DNS, ingreso HTTPS, certificado y rutas privadas en Kubero. | **Por confirmar** con la administración de Kubero. |
| TEST | Operar y verificar Gateway y Match. Conservar evidencia de las pruebas desde una red cliente. | **Por confirmar** en el equipo. |
| TEST | Verificar el volumen, autorizar intervenciones sobre PostgreSQL y definir custodia y retención de respaldos. | **Por confirmar** para operación de infraestructura y custodia del respaldo. |
| TEST | Registrar la aceptación de B02 y dar seguimiento a la limitación TLS. | **Por confirmar** quién registra la decisión y quién da seguimiento. La aceptación corresponde al equipo. |
| Production | Definir quién opera la aplicación de Roomies y la base de negocio, con TLS verificado, respaldo y recuperación. La aplicación universitaria de demostración queda fuera del alcance. | **Por confirmar** para la etapa Production de Roomies. |

## Dominios e imágenes

Inventario de código respecto de `b68c641` y del contrato de microservicios Sprint 3 v2. Las rutas son relativas a `taller-de-integra-dos/roomies-web`. En Kubero, ajustar el contexto si el checkout comienza en la raíz del repositorio. Usar `PORT=8000` para el primer ensayo.

| Componente | Estado en la base | Contexto | Dockerfile | Puerto y healthcheck |
|---|---|---|---|---|
| Gateway | FastAPI ejecutable | `backend/api-gateway` | `backend/api-gateway/Dockerfile` | `PORT`, 8000 por defecto. GET `/health` exige 200 y `{"status":"ok"}`. |
| Auth/Users | FastAPI ejecutable. Identidad de negocio y perfil | `.` | `backend/services/auth-users-service/Dockerfile` | `PORT`, 8000 por defecto. GET `/health` en loopback. |
| Listado/Applications | FastAPI ejecutable. Publicaciones y postulaciones | `.` | `backend/services/listado-applications-service/Dockerfile` | 8000 fijo. GET `/health` en loopback. |
| Match/Conexión | FastAPI ejecutable. Solicitudes de conexión | `.` | `backend/services/match-conexion-service/Dockerfile` | 8000 fijo. GET `/health` en loopback. |
| Convivencia/Mensajería | FastAPI ejecutable para incorporación y consultas de arriendo. Mensajería queda pendiente | `.` | `backend/services/convivencia-mensajeria-service/Dockerfile` | 8000 fijo. GET `/health` en loopback. Su ciclo de arranque incluye recuperación. |
| Reputación/Historial/Reportes | Servicio FastAPI de Reportes disponible en el código | `.` | `backend/services/reportes-service/Dockerfile` | 8000 fijo. GET `/health` en loopback. |
| Next.js | Imagen de desarrollo local | `.` | `frontend-next/Dockerfile.local` | 3000. Sin HEALTHCHECK en el Dockerfile. |

Los Dockerfiles de dominio copian `backend/service_runtime` desde el contexto común. Los healthchecks HTTP verifican que el proceso responde. La disponibilidad de Auth y SQL se comprueba por separado. Validar si Kubero usa HEALTHCHECK del contenedor o necesita configurar una sonda propia.

## Configuración y dependencias

**PostgreSQL.** Seleccionar `ROOMIES_RUNTIME_MODE=kubero` sin `ROOMIES_LOCAL_MODE=1`. Configurar `ROOMIES_KUBERO_DB_HOST`, `ROOMIES_KUBERO_DB_PORT`, `ROOMIES_KUBERO_DB_NAME` y `ROOMIES_KUBERO_DB_SSLROOTCERT` con el destino autorizado y una ruta absoluta a la CA montada. El DSN de cada proceso debe concordar con el destino, el rol esperado y la ruta de la CA. Entregar DSN y credenciales por el mecanismo de secretos de la plataforma.

| Variable del DSN | Rol de ejecución | Esquema en `private-v1` |
|---|---|---|
| `AUTH_USERS_DATABASE_URL` | `sql_auth_users` | `auth_users` |
| `LISTADO_DATABASE_URL` | `sql_listado_applications` | `listado_applications` |
| `MATCH_DATABASE_URL` | `sql_match_conexion` | `match_conexion` |
| `CONVIVENCIA_DATABASE_URL` | `sql_convivencia_mensajeria` | `convivencia_mensajeria` |
| `REPORTES_DATABASE_URL` | `sql_reportes` | `reportes` |

El DSN usa un único nombre DNS, puerto explícito, base y contraseña codificada para URI. `ROOMIES_KUBERO_DB_HOST` y el host del DSN deben coincidir exactamente. La política admite el formato de un Service de Kubernetes, por ejemplo `roomies-db.roomies-test.svc.cluster.local`, con el dominio real del clúster. También admite el formato corto `roomies-db` cuando el DNS del proceso cliente lo resuelve. Usar el nombre autorizado para la etapa y comprobar desde el host real de FastAPI que resuelve al servicio de PostgreSQL previsto. Los nombres de ejemplo solo ilustran el formato. [DNS de Services en Kubernetes](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/).

La política predeterminada de Kubero usa `DB_SSLMODE=verify-full` cuando la variable está ausente. En ese caso, la consulta del DSN admite exactamente `sslmode=verify-full`, `sslrootcert` y `gssencmode=disable`. La política rechaza parámetros adicionales, repetidos, `PGHOSTADDR` y `PGSERVICE`. El validador comprueba la sintaxis del destino y que el archivo indicado existe. Al conectar, libpq exige TLS y verifica la cadena de confianza y el nombre exacto que usa el cliente. La instancia de ensayo tiene `ssl=off`: la conexión con TLS sigue bloqueada hasta que la administración de Kubero habilite TLS, provea un certificado que cubra el nombre usado por el cliente y distribuya la CA. La conexión debe comprobarse con `verify-full` desde la red de cada proceso. [Verificación TLS en libpq](https://www.postgresql.org/docs/17/libpq-ssl.html).

**Excepción explícita para ensayos SQL sin TLS en Kubero TEST.** El validador compartido permite `DB_SSLMODE=disable` únicamente con todas estas variables y valores exactos:

| Variable | Valor requerido para la excepción |
|---|---|
| `ROOMIES_RUNTIME_MODE` | `kubero` |
| `ROOMIES_DEPLOYMENT_ENV` | `test` |
| `ROOMIES_KUBERO_ALLOW_INSECURE_TEST_DB` | `true` |
| `DB_SSLMODE` | `disable` |
| `ROOMIES_KUBERO_DB_HOST` | `roomies-db-test2-postgres` |
| `ROOMIES_KUBERO_DB_PORT` | `5432` |
| `ROOMIES_KUBERO_DB_NAME` | `roomies-db-test2` |

El DSN propio de cada servicio debe coincidir con ese destino, mantener su rol y credencial válidos y contener exactamente `sslmode=disable` y `gssencmode=disable`, sin `sslrootcert`. En esta excepción no se requiere `ROOMIES_KUBERO_DB_SSLROOTCERT`. El nombre de base con guiones `roomies-db-test2` solo se admite dentro de la excepción; fuera de ella se mantiene la regla general `[a-z_][a-z0-9_]{0,62}`. No se admiten otros destinos, ni siquiera el FQDN equivalente al host corto. Se conservan los controles de parámetros duplicados, roles, credenciales y overrides peligrosos. Siguen siendo necesarios el proyecto Supabase y la configuración de identidad existente, sin `ROOMIES_LOCAL_MODE=1`.

El validador devuelve el DSN original: no lo reconstruye, no corrige discrepancias con `DB_SSLMODE` y no implementa fallback si falla TLS. En modo Kubero, un valor de `DB_SSLMODE` vacío o distinto de `verify-full` y `disable` se rechaza; `disable` se rechaza si falta cualquier condición de la excepción. Los modos `supabase` y `disposable` mantienen sus políticas previas y no utilizan este selector.

Esta excepción permite ensayos SQL **sin cifrado ni verificación criptográfica del servidor**; no acredita TLS ni completa SCRUM-100. El equipo confirmó su aprobación y su validación real desde Match el 23 de noviembre de 2026, según la evidencia anterior. La etapa se declara mediante variables: en producción deben excluirse la autorización de la excepción y el acceso de red a la base TEST para evitar que una copia accidental de toda la configuración la habilite. La resolución del nombre corto depende del namespace del consumidor: quedó comprobada desde Match y sigue pendiente desde los demás consumidores previstos.

Listado, Match, Convivencia y Reportes usan `database_url()` en sus repositorios. Auth/Users también lo usa en `PostgresUsers`, pero su selección actual de perfiles en modo `kubero` sigue pasando por `PostgresDatabaseSettings` y `PostgresProfileRepository`, que tienen configuración propia y rechazan `sslmode=disable` en staging. Este cambio no modifica esos adaptadores ni habilita las rutas extendidas de Auth/Users. Por tanto, aceptar el DSN compartido no demuestra integración funcional de todos los microservicios.

**Identidad.** Configurar `ROOMIES_SUPABASE_PROJECT_REF` y `ROOMIES_AUTH_PROVIDER_URL` para el mismo proyecto. Si se fija `ROOMIES_JWT_ISSUER`, debe ser el origen seleccionado seguido de `/auth/v1`. Auth/Users también tiene configuración propia de Supabase (`SUPABASE_URL`, `SUPABASE_JWT_ISSUER`, audiencia `authenticated`, algoritmos `ES256,RS256`) y usa `ROOMIES_AUTH_PUBLISHABLE_KEY` en el flujo compartido. El PostgreSQL de negocio queda en Kubero.

**Red y código de integración.** Configurar `AUTH_USERS_UPSTREAM_URL`, `LISTADO_UPSTREAM_URL`, `MATCH_UPSTREAM_URL` y `CONVIVENCIA_UPSTREAM_URL` donde corresponda. Proveer `ROOMIES_INTERNAL_TOKEN` a los emisores y receptores de llamadas que lo requieren. El Gateway refleja el origen en el preflight de las rutas locales. Acordar los orígenes permitidos para el ingreso público antes de habilitar el recorrido. Para Next.js fijar `FASTAPI_ORIGIN`, `WEB_AUTH_FASTAPI_ORIGIN`, `WEB_AUTH_ORIGIN`, `WEB_AUTH_ENABLED`, `WEB_AUTH_PROVIDER`, `WEB_SUPABASE_ORIGIN` y `WEB_SUPABASE_PUBLISHABLE_KEY` según el entorno web. Expo debe usar el Gateway HTTPS y el mismo proyecto de identidad.

La preparación SQL no habilita el recorrido integrado. El código integrado del Gateway y de Auth/Users reconoce `kubero`. El Gateway habilita las rutas de negocio y desactiva `/docs` y `/openapi.json` en ese modo. Auth/Users activa el contrato compartido y programa el worker de limpieza en su arranque normal. Queda por confirmar la revisión y configuración efectivas en TEST y explicar la discrepancia de OpenAPI público registrada más abajo. En `b68c641`, Match admite los alias `listado` y `listado-applications`. El Gateway ya registra `GET /api/arriendos/mio` y `GET /api/arriendos/{id}` en su tabla de rutas. El validador HTTP compartido admite `CONVIVENCIA_UPSTREAM_URL` como origen HTTPS en modo `supabase`. Las sondas de conectividad y rechazo sin sesión se registran más abajo. Queda pendiente verificar los recorridos autenticados, el destino SQL y los permisos efectivos de cada servicio. Coordinar las rutas, el despliegue y las pruebas del recorrido F01 con SCRUM-102 y los responsables de cada servicio. El bootstrap local no provee Convivencia. Para imágenes en Auth/Users y Listado, definir la persistencia de `ROOMIES_IMAGE_DIR` y comprobar los permisos de escritura del contenedor.

## Matriz de validación en Kubero

| Validación | Evidencia en la etapa `test` | Criterio de aceptación | Estado |
|---|---|---|---|
| DNS y HTTPS público | El [`/health` del Gateway](https://roomies-gateway-test.inf.uct.cl/health) devolvió **HTTP 200** con `{"status":"ok"}` el 22 de noviembre de 2026. El 24 de noviembre devolvió el mismo JSON por HTTPS desde un PC de Temuco. | DNS correcto, certificado y cadena válidos, HTTP 200 con el JSON esperado desde un cliente externo al clúster. | **Parcial.** Respuesta pública comprobada desde Temuco. Falta registrar la validación del certificado y su cadena. |
| Conectividad privada | El equipo comprobó TCP al puerto `5432` y conectividad desde Match al Service `roomies-db-test2-postgres`. El ayudante informó que la base es interna y que la plataforma administra el aislamiento entre proyectos. | DNS y puerto accesibles por los consumidores previstos. Healthchecks accesibles desde el Gateway. Servicios y SQL carecen de entrada pública. | **Parcial.** Quedan por verificar los demás consumidores y las reglas de ingreso y aislamiento que se exijan para el cierre. |
| Match → PostgreSQL con excepción TEST | El 23 de noviembre de 2026 el equipo comprobó la conexión de `roomies-match-test`, imagen `sha-72e4bd6`, Pod listo `1/1`, mediante `PostgresConnections().connect()`. Obtuvo `sql_match_conexion`, base `roomies-db-test2`, puerto `5432` y `ssl=False`. El 24, el ayudante reportó continuidad de Match tras reiniciar PostgreSQL. | Destino, rol y estado de cifrado esperados desde el contenedor real, con excepción TEST explícitamente autorizada. | **Comprobado por el equipo** para la conexión y las consultas de metadatos de solo lectura sin TLS. La continuidad posterior al reinicio se basa en el reporte del ayudante. El recorrido HTTP de negocio queda pendiente. |
| Lectura y escritura SQL de ensayo | Lectura y escritura comprobadas con la tabla `prueba_persistencia_scrum100` en la base de ensayo. El 22 de noviembre de 2026 sigue existiendo el registro de `public.prueba_persistencia_scrum100` con `id=1` y `mensaje='Roomies SCRUM-100'`. | Escribir y recuperar un registro en la tabla de ensayo. | **Comprobado** para la sonda SQL. El recorrido de escritura y lectura desde clientes a través de FastAPI queda pendiente. |
| Roles SQL limitados | `roomies_lector_test` se autenticó correctamente. Se permitió `SELECT` y se denegó `INSERT`. Para `sql_match_conexion` se comprobaron los atributos del rol, los permisos sobre la base, `public` y la tabla de ensayo, y la ausencia de membresías directas. | Desde la red de cada servicio, verificar su rol y sus permisos efectivos. Los roles de ejecución carecen de privilegios de superusuario, creación de roles o bases y propiedad de objetos del dominio. | **Parcial.** Comprobado para los permisos registrados de Match en TEST. Falta validar los roles de ejecución sobre las tablas de cada dominio. |
| TLS de PostgreSQL | El equipo observó `ssl=off` y una sesión de Match con `ssl=False`. El ayudante confirmó que la instalación actual carece de habilitación TLS para PostgreSQL del complemento. | Conexión desde la red de cada servicio con `verify-full`, CA válida y certificado que cubra el DNS usado. | **Bloqueado por la plataforma.** El cliente conserva `verify-full` como política predeterminada. La excepción TEST cubre únicamente el ensayo sin cifrado. |
| Aislamiento de esquemas | Se denegaron `SELECT` e `INSERT` a Match en la tabla de ensayo de `public`. Las tablas de los dominios aún no se han migrado y sus roles respectivos quedan por configurar. | Lectura propia permitida, acceso cruzado denegado y rol de migraciones separado. | **Pendiente.** |
| Persistencia | El equipo registró `data_directory=/var/lib/postgresql/data/pgdata`, `fsync=on` y persistencia declarada en el YAML. El 24 de noviembre el ayudante confirmó el volumen persistente de 8 GiB y reportó que el reinicio controlado conservó el mismo volumen y el registro. | El dato reaparece desde el volumen previsto tras un reinicio y un reemplazo controlados. Se documenta la política de retención y se repite con imágenes si aplica. | **Reinicio confirmado por el ayudante.** Sigue pendiente la verificación directa del PVC y su retención. El reemplazo diferenciado del Pod queda sin acreditar. |
| Respaldo y restauración | El equipo recuperó el registro de ensayo en `roomies_restore_scrum100_24nov` y lo comprobó también en origen. El ayudante informó que generó el archivo `roomies-db-test2.dump` antes del reinicio. | Restauración reproducible con acceso acotado. Datos, esquemas y permisos comprobados, con alcance, retención y tiempos documentados. | **Parcial.** Recuperación del registro comprobada con el respaldo del equipo. Faltan verificar una copia externa duradera, los permisos efectivos y el alcance operativo. |
| Next.js y Expo | Pendiente probar inicio de sesión, petición autenticada y rechazo sin JWT desde web, Expo nativo y Expo Web, con preflight donde aplique. | Los clientes usan Gateway HTTPS y el mismo emisor, y completan los flujos acordados. | **Pendiente de integración.** |

## Primer ensayo de FastAPI y PostgreSQL en una etapa aislada

Usar este procedimiento para repetir las comprobaciones y completar los puntos pendientes cuando se autorice operar en Kubero.

1. Confirmar etapa aislada, dominio de ingreso, procedimiento de publicación de imágenes y acceso a logs con el equipo de Kubero. Registrar etapa, SHA de la imagen y fecha. Construir el Gateway con contexto `backend/api-gateway` y publicar solo el ingreso HTTPS de esa imagen, sin configuración SQL. Consultar `https://<gateway-de-ensayo>/health` desde un cliente externo al clúster con verificación normal del certificado. Esperar HTTP 200 y `{"status":"ok"}`.
2. Obtener una instancia PostgreSQL de ensayo con DNS privado, puerto, base, rol de prueba de privilegios mínimos y credencial entregada como secreto. Confirmar TLS, SAN y CA. Ejecutar una sonda SQL independiente desde la red privada de esa etapa. Usar un cliente PostgreSQL compatible y fijar `sslmode=verify-full`, la CA y `gssencmode=disable` con un tiempo límite de conexión. Con una transacción de solo lectura, ejecutar:

   ```sql
   BEGIN READ ONLY;
   SELECT current_user, current_database();
   SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid();
   ROLLBACK;
   ```

   Confirmar rol y base esperados y `ssl = true`. Si la conexión falla, registrar si falló DNS, TCP, TLS o autenticación usando salidas sanitizadas. La sonda no requiere aplicar migraciones ni arrancar Convivencia. Pasar a las pruebas por dominio con TLS únicamente después de verificarlo y disponer de esquemas de ensayo provisionados. Si se autoriza por separado el ensayo sin TLS, usar exclusivamente la excepción TEST documentada arriba y registrar `ssl = false` como conexión sin cifrado, nunca como validación TLS. No reintentar automáticamente con `disable` tras un fallo de TLS.
3. Registrar resultados y pendientes en SCRUM-100 con etapa, SHA, verificación ejecutada y evidencia sanitizada. Programar los ensayos de reinicio, reemplazo y restauración por separado en recursos desechables.

## Procedimiento de referencia para verificar persistencia y reemplazo

El equipo dejó preparado este procedimiento. El reinicio reportado por el ayudante se registra arriba con la evidencia recibida. Los pasos siguientes sirven para completar la trazabilidad del volumen y comprobar un reemplazo por separado si el alcance de cierre lo exige.

1. Acordar con la administración un recurso PostgreSQL TEST aislado, ventana de interrupción, responsable, respaldo recuperable y plan de recuperación. Identificar el controlador del Pod, namespace, UID del Pod, contenedor PostgreSQL, PVC/PV, montaje y política de retención. No operar si no se puede identificar inequívocamente el PostgreSQL objetivo; la opción «Reiniciar» de la aplicación no basta.
2. Antes de la intervención, consultar y registrar el contenido existente de `public.prueba_persistencia_scrum100` (`id=1`, `mensaje='Roomies SCRUM-100'`), junto con `current_database()`, `pg_postmaster_start_time()` y `SHOW data_directory`. Usar un rol autorizado para esa tabla: la conexión de Match no demuestra que tenga permiso para leerla. No crear tablas ni aplicar migraciones. Confirmar que el dato está confirmado y presente antes del evento; guardar fecha y evidencia sanitizada.
3. Solicitar primero un reinicio controlado del proceso/contenedor PostgreSQL mediante un mecanismo identificado por la administración. No reiniciar solo Match o la aplicación auxiliar. Esperar disponibilidad y volver a consultar el registro. Comparar hora de arranque, identidad del contenedor y volumen; documentar el evento y el resultado. La hora de arranque por sí sola no identifica un reemplazo de Pod.
4. En un ensayo separado, solicitar el reemplazo controlado del Pod PostgreSQL por su controlador, conservando el PVC/PV. No eliminar el complemento, la aplicación de base de datos, el StatefulSet ni los volúmenes, ni cambiar simultáneamente versión o configuración. Exigir evidencia del cambio de UID del Pod y de la continuidad del volumen antes de considerar realizado el reemplazo.
5. Tras cada evento, repetir las consultas del paso 2 y la sonda de conexión desde Match, comparar exactamente el registro y el montaje y registrar tiempos de indisponibilidad. Si el dato falta o cambia el volumen, detener el ensayo, conservar evidencia y activar la recuperación acordada; no reinsertar el registro para simular persistencia.
6. Registrar por separado reinicio y reemplazo como aprobados o fallidos, con antes/después, responsable, fecha, recurso y resultado. Documentar retención de volúmenes y respaldos. Si se evalúan imágenes, repetir su comprobación en el almacenamiento correspondiente. Ningún paso de este procedimiento se ejecutó durante esta actualización documental.

## Alcance, pendientes y criterio de cierre de SCRUM-100

Las fuentes disponibles son el [anexo técnico de SCRUM-99, §15 y §21](../SCRUM-99-anexo-tecnico.md) y la [matriz contractual, D08 y D09](../contracts/SCRUM-99-contrato-alcance-S3-v1.4.md). Identifican SCRUM-100 como **S3R-B02: validar Kubero y fijar la topología**, con PostgreSQL de negocio en Kubero, Supabase Auth separado y host de procesos decidido mediante pruebas de red y permisos. El anexo pide confirmar en Jira volumen persistente, backup, responsables y criterios de aceptación. No se encontró en el worktree el PDF original del backlog ni una aceptación final del ticket que permita reemplazar esos criterios por inferencias.

**Evidencia de B02.** El equipo comprobó el Gateway público por HTTPS, la conexión privada real de Match a PostgreSQL con un rol limitado, permisos de ese rol sobre recursos de ensayo y la recuperación de un registro desde un respaldo. El ayudante confirmó la persistencia del registro tras el reinicio controlado con el mismo volumen. Esta evidencia sustenta la viabilidad de la topología A en TEST para Gateway, Match y PostgreSQL.

**Veredicto al 24 de noviembre de 2026.** SCRUM-100 sigue en curso. Es viable proponer un cierre acotado a TEST cuando el equipo registre su aceptación y se cumplan los demás criterios de B02 que se acuerden. D08 y la síntesis local de B02 no explicitan TLS como requisito contractual original. La matriz técnica exige `verify-full` y ese criterio sigue bloqueado por la limitación de la plataforma comunicada por el ayudante. La autorización previa cubre los ensayos TEST sin cifrado. Cerrar con TLS pendiente requiere una decisión explícita del equipo y seguimiento asignado. En producción se conserva `verify-full` obligatorio.

### Decisiones del equipo para cerrar SCRUM-100

- [ ] Aprobar la topología A para TEST y acordar qué consumidores y comprobaciones de red y permisos se requieren para cerrar B02. Confirmar los responsables operativos por etapa.
- [ ] Completar la evidencia técnica de HTTPS del Gateway con el registro de validación del certificado y su cadena.
- [ ] Acordar si el reporte del reinicio y del mismo volumen basta para B02 o si se requiere inspección del PVC, evidencia de retención y una prueba separada de reemplazo.
- [ ] Acordar la custodia duradera y retención del respaldo de TEST y confirmar quién verificará la recuperación.
- [ ] Registrar si se acepta cerrar B02 con TLS pendiente para TEST. Documentar el límite de la excepción, el responsable del seguimiento y cuándo se retomará la verificación de `verify-full`.

### Entregas de SCRUM-101 y SCRUM-102

- **SCRUM-101 · S3R-B03.** Ensayar y ejecutar la migración de los datos de negocio a PostgreSQL de Kubero, preservando datos e identidades. Corresponden aquí el inventario de origen, el respaldo y plan de recuperación de la migración, y la comparación verificable antes y después.
- **SCRUM-102.** Desplegar el Gateway y los servicios de dominio separados con persistencia duradera, identificar las revisiones desplegadas y verificar la operación de cada servicio, su conectividad y sus permisos efectivos sobre las tablas de dominio. El despliegue completo y sus pruebas quedan para ese alcance.

### SCRUM-102 · Primera validación del Gateway en Kubero TEST

**Evidencia aportada por el equipo.** El build Linux/AMD64 y el smoke Docker fueron aprobados. La imagen se publicó en GHCR y en `roomies-gateway-test` se configuró `ghcr.io/cparra2007/roomies-api-gateway:sha-1267d9e`, con `ROOMIES_RUNTIME_MODE=kubero`. La etiqueta anterior era `sha-7575e2d`. El pod nuevo se observó listo y con cero reinicios.

| Sonda observada | Resultado | Alcance |
|---|---|---|
| `GET /health` | `200` | El proceso del Gateway respondió. |
| `GET /api/regiones` | `503` | La ruta pública fue despachada. El estado es compatible con Listado sin upstream configurado. |
| `GET /docs` y `GET /openapi.json` | `404` en ambas | Los endpoints de documentación quedaron inaccesibles. |
| `GET /internal/v1/identidad` | `404` | La ruta privada de identidad quedó inaccesible desde el Gateway. |

#### Discrepancia pendiente · OpenAPI público del Gateway · 29 de noviembre de 2026

El equipo observó por el ingreso HTTPS público `401` en `GET /conexiones/aceptadas`, `200` en `GET /docs` y `GET /openapi.json`, y `404` con `{"detail":"Ruta no disponible."}` en `GET /internal/v1/identidad`. La consulta de solo lectura al esquema confirmó OpenAPI `3.1.0`, título `FastAPI`, versión `0.1.0` y las rutas `/health` (GET), `/usuarios/me` (GET/PATCH) y `/{path}` (GET/PUT/POST/DELETE/OPTIONS/PATCH).

La ruta genérica es compatible con el despachador de negocio anterior a `b74e7ed` en modo local o `supabase`, y con el Gateway actual en esas mismas configuraciones. El esquema no permite identificar la revisión. En el código de SCRUM-102, `ROOMIES_RUNTIME_MODE=kubero` habilita el despacho y deshabilita ambos endpoints de documentación, incluso con `ROOMIES_LOCAL_MODE=1`. El `200` público posterior difiere del `404` histórico de la tabla anterior. Queda pendiente confirmar el `imageID` y la revisión OCI de cada réplica, el comando efectivo, el backend del ingreso y los valores efectivos de esas dos variables. Registrar solo esos campos, sin exportar el entorno completo.

#### Integración Gateway → Match · 24 de noviembre de 2026

El equipo observó el Gateway y `roomies-match-test` en el namespace `roomies-test`. Desde la consola del Gateway, `GET http://roomies-match-test-kuberoapp:80/health` devolvió HTTP `200` y `{"status":"ok"}`, lo que confirma el acceso al Service privado de Match por el puerto `80`.

| Configuración | Sonda pública sin sesión | Resultado observado |
|---|---|---|
| Antes de configurar el upstream de Match | `GET https://roomies-gateway-test.inf.uct.cl/conexiones/aceptadas` | HTTP `503`, `{"detail":"Servicio no configurado."}`. |
| Con `MATCH_UPSTREAM_URL=http://roomies-match-test-kuberoapp:80` y `ROOMIES_RUNTIME_MODE=kubero` | La misma petición | HTTP `401`, `{"detail":"Se requiere sesión válida."}`, a las 23:56:22 GMT del 24 de noviembre de 2026. |

El cambio de `503` a `401` tras configurar el upstream es consistente con el enrutamiento por el Gateway hasta el control de autenticación de Match. Siguen pendientes el flujo autenticado, las operaciones de negocio con PostgreSQL y su persistencia.

#### Integración Gateway → Auth/Users en Kubero TEST

El equipo ejecutó las tres sondas desde la consola de `roomies-gateway-test`. Auth/Users siguió ejecutando la imagen existente de Benja, `ghcr.io/benjitapley/roomies-auth-users:sha-eca88225c21a78a91fef150f5dda767bdf61c0bd`, sin reemplazarla por la candidata `sha-83a4923`.

| Sonda | Resultado observado | Alcance |
|---|---|---|
| `GET http://roomies-auth-users-test-kuberoapp:80/health` | HTTP `200`, `{"status":"ok"}` | Conectividad directa desde el contenedor del Gateway al Service privado de Auth/Users. |
| `GET http://roomies-auth-users-test-kuberoapp:80/api/usuarios/me` | HTTP `401`, `{"detail":"Se requiere sesión válida."}` | La ruta canónica del Service privado rechaza la solicitud sin sesión. |
| `GET http://127.0.0.1:8000/api/usuarios/me` | HTTP `401`, `{"detail":"Se requiere sesión válida."}` | El proceso local del Gateway devuelve el mismo rechazo observado en el Service privado. |

La coincidencia de las respuestas `401` es consistente con el enrutamiento del Gateway hacia Auth/Users hasta el rechazo sin sesión. La comprobación por HTTPS público se registra abajo. Quedan pendientes una operación autenticada con PostgreSQL y Supabase Auth y la comprobación de persistencia de negocio.

#### Integración Gateway → Listado, Convivencia y Reportes en Kubero TEST

Desde la consola de `roomies-gateway-test`, el equipo probó las aplicaciones existentes en Kubero TEST. Para cada servicio hizo un `GET` directo de salud, un `GET` directo sin sesión a la ruta protegida y el mismo `GET` sin sesión por el Gateway local (`http://127.0.0.1:8000`). La revisión efectiva de las tres aplicaciones queda por confirmar. Las imágenes locales `sha-83a4923` se documentan por separado.

| Servicio y origen privado | `GET /health` directo | Ruta protegida sin sesión | Resultado directo y vía Gateway local |
|---|---|---|---|
| Listado · `http://roomies-listado-test-kuberoapp:80` | HTTP `200`, `{"status":"ok"}` | `GET /api/publicaciones/mias` | HTTP `401` en ambas sondas, `{"detail":"Se requiere sesión válida."}` |
| Convivencia · `http://roomies-convivencia-test-kuberoapp:80` | HTTP `200`, `{"status":"ok","scope":"incorporacion-mensajeria-v1"}` | `GET /api/arriendos/mio` | HTTP `401` en ambas sondas, `{"detail":"Se requiere sesión válida.","code":"UNAUTHENTICATED"}` |
| Reportes · `http://roomies-reportes-test-kuberoapp:80` | HTTP `200`, `{"status":"ok"}` | `GET /api/reportes/mios` | HTTP `401` en ambas sondas, `{"codigo":"NO_AUTENTICADO","mensaje":"Se requiere sesión válida."}` |

Las respuestas directas confirman la conectividad privada desde el contenedor del Gateway. La coincidencia de estado y cuerpo en cada par de sondas protegidas es consistente con el enrutamiento del Gateway hasta el control de autenticación del servicio.

#### Sondas HTTPS públicas sin sesión · 29 de noviembre de 2026

El equipo ejecutó cuatro peticiones `GET` sin sesión contra [el ingreso HTTPS de roomies-gateway-test](https://roomies-gateway-test.inf.uct.cl). Respondieron las aplicaciones existentes en Kubero TEST. Los builds y smoke locales de SCRUM-102 con etiqueta `sha-83a4923` se documentan por separado.

| Ruta | Resultado observado | HSTS | `Cache-Control` |
|---|---|---|---|
| `/api/usuarios/me` | HTTP `401`, `{"detail":"Se requiere sesión válida."}` | Presente | `no-store` |
| `/api/publicaciones/mias` | HTTP `401`, `{"detail":"Se requiere sesión válida."}` | Presente | `no-store` |
| `/api/arriendos/mio` | HTTP `401`, `{"detail":"Se requiere sesión válida.","code":"UNAUTHENTICATED"}` | Presente | `no-store` |
| `/api/reportes/mios` | HTTP `401`, `{"codigo":"NO_AUTENTICADO","mensaje":"Se requiere sesión válida."}` | Presente | Ausente |

Las sondas acreditan acceso HTTPS y respuesta de las rutas protegidas sin sesión. Los estados y cuerpos son compatibles con el enrutamiento del Gateway observado en las sondas privadas. Quedan pendientes las operaciones autenticadas y la persistencia de negocio.

#### Auth/Users · Build y smoke Docker locales

Se construyó `roomies-auth-users:sha-83a4923` para `linux/amd64`, con revisión OCI `83a4923f4dd7da5ddee022d8d05ad93e37db616c` e ID local `sha256:d7308cee212460f0ff8bd9318eafb4e957ac83c40b4f582afd2fcf5c9538250c`. El smoke usó `ROOMIES_RUNTIME_MODE=kubero` y `--network none`, sin DSN ni credenciales de Auth o Storage. Por loopback interno, `GET /health` devolvió HTTP `200` con `{"status":"ok"}` y `GET /api/usuarios/me` sin sesión devolvió HTTP `401` con `Cache-Control: no-store`. Se comprobaron la escucha en `0.0.0.0:8000`, el UID/GID efectivo `10001:10001` y `pip check`. El contenedor temporal se retiró y pasaron las 17 pruebas aisladas seleccionadas.

El arranque normal en `kubero` crea el worker de limpieza de fotos. Sin configuración de Storage, el intento falla durante la validación local, antes de consultar la cola SQL o llamar a Storage. Con DSN y Storage habilitados, el worker puede modificar la cola y eliminar objetos. Para un nuevo smoke que deba impedir el arranque de workers, ejecutar Uvicorn con `--lifespan off` y registrar ese alcance. La candidata `sha-83a4923` sigue local. Su publicación y despliegue en Kubero TEST quedan pendientes, al igual que el flujo autenticado. Las sondas en TEST se hicieron con la imagen existente.

#### Listado, Convivencia y Reportes · Build y smoke Docker locales

Las tres imágenes se construyeron para `linux/amd64` con revisión OCI `83a4923f4dd7da5ddee022d8d05ad93e37db616c`. Los smoke tests se ejecutaron en modo `kubero`, por loopback interno, con `--network none`, `--pull never` y Uvicorn con `--lifespan off`. En cada contenedor se verificaron el UID/GID efectivo `10001:10001`, la escucha en `0.0.0.0:8000` y la eliminación del contenedor temporal.

| Imagen local | ID local | Salud | Ruta protegida sin sesión |
|---|---|---|---|
| `roomies-listado-applications:sha-83a4923` | `sha256:97e2f20a5d4b65564d74ffdecb92b051f43842899073d1fa75d8e89e1dbbc882` | `GET /health` → `200` | `GET /api/publicaciones/mias` → `401` |
| `roomies-convivencia-mensajeria:sha-83a4923` | `sha256:0acb17f7bb465fe39c5a8046e2494f423371860ed8ffb0a780ec313147f5ef28` | `GET /health` → `200` | `GET /api/arriendos/mio` → `401` |
| `roomies-reportes:sha-83a4923` | `sha256:c95dff04c876e6272a3bcc1136d7012fce08a45c6722d551c80bbb51566c5fdf` | `GET /health` → `200` | `GET /api/reportes/mios` → `401` |

En la validación aislada previa se aprobaron 44 pruebas con dobles, 41 de Convivencia y 3 de Reportes, con conexiones externas y PostgreSQL bloqueados. Los smoke Docker se limitaron al arranque, la escucha y el rechazo sin sesión. Los workers quedaron apagados y la validación SQL y las operaciones autenticadas quedan pendientes. Las tres imágenes siguen locales, pendientes de publicación en GHCR y despliegue en Kubero TEST.

**Pendiente.** Confirmar los `imageID` efectivos y cotejarlos con los digests publicados en GHCR. Verificar la base y el rol efectivos de cada servicio de SCRUM-102 y sus permisos de negocio. Coordinar con SCRUM-103 la autenticación y los reintentos entre servicios. Los recorridos autenticados y la persistencia duradera por dominio requieren evidencia independiente.
