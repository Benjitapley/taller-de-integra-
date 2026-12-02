# PostgreSQL 17.6 con TLS para Roomies TEST

Aplicación nueva e independiente en `roomies` → `test`. El nombre candidato es `roomies-pg-tls-test`. Antes de generar la identidad definitiva, verificar que la app, Service, dominio y PVC propuestos estén libres en el namespace real. Los recursos conocidos `roomies-db-test2`, `roomies-match-test` y `server` quedan fuera de este procedimiento. [Guía PostgreSQL con TLS de Kubero UCT](https://benjaminespinozafk.github.io/kubero-uct-docs/extras/postgres-tls.html)

El Dockerfile conserva `PGDATA=/var/lib/postgresql/data/pgdata`, puerto 5432 y socket bajo `/tmp`. El entrypoint delega la inicialización a la imagen oficial. Exige `TLS_REQUIRED=true` y usa SCRAM para todo TCP cifrado. Frente al ejemplo institucional, se excluyen las excepciones TCP loopback y se mantiene solo el socket local para inicializar. Limitar el acceso a la terminal del contenedor de base porque ese socket usa `trust`. El contexto de build incluye solo el Dockerfile y el entrypoint.

## Preparación local y publicación

1. En Linux o WSL, desde una carpeta privada con permisos del custodio fuera del repo, ejecutar `bash /ruta/al/generar-certificados.sh roomies-pg-tls-test roomies test` tras confirmar nombre y namespace. El script deriva `roomies-test` de pipeline y etapa, y emite el SAN corto `roomies-pg-tls-test-kuberoapp` y sus variantes. Si el namespace o el dominio de clúster no sigue la convención de la guía, confirmar el SAN antes de emitir. Custodiar `ca.key` separada y con copia cifrada recuperable. Distribuir solo `ca.crt` en solo lectura a los clientes. Tratar `TLS_KEY_B64.txt` como clave privada. Introducir los valores mediante el mecanismo autorizado de Kubero, con acceso restringido a la configuración. Ausencia de un canal que proteja esos valores bloquea el despliegue.
2. Desde PowerShell, situado en este directorio, fijar el propietario GHCR autorizado en `ROOMIES_GHCR_OWNER`. Autenticarse con el mecanismo aprobado de GitHub/GHCR antes del push. Usar una etiqueta nueva por revisión y registrar el digest de la base y el publicado. Los comandos siguientes son para la futura ejecución autorizada.

   ```powershell
   if ($env:ROOMIES_GHCR_OWNER -cnotmatch '^[a-z0-9][a-z0-9-]*$') { throw 'Falta propietario GHCR aprobado' }
   $image = "ghcr.io/$($env:ROOMIES_GHCR_OWNER)/roomies-pg-tls-test:17.6-scrum101-v1"
   docker build --pull --tag $image .
   if ($LASTEXITCODE -ne 0) { throw 'Fallo de build' }
   docker push $image
   if ($LASTEXITCODE -ne 0) { throw 'Fallo de publicación' }
   docker buildx imagetools inspect $image
   if ($LASTEXITCODE -ne 0) { throw 'No se pudo verificar la imagen' }
   ```

   En GitHub Packages, hacer pública **esta imagen sin secretos**, como exige la guía. Verificar lectura anónima del digest antes de desplegar. Confirmar arquitectura de los nodos antes de publicar si difiere de la del constructor.
3. Validar en un laboratorio sintético nuevo antes de usar Kubero. Ejecutar `bash -n` sobre ambos scripts, verificar SAN y cadena con `openssl verify -purpose sslserver -verify_hostname ...` y comprobar que un nombre equivocado falla. Arrancar desde la imagen con raíz de solo lectura, `/tmp` escribible y volumen exclusivo. Probar arranque inicial, arranque con volumen existente, ausencia de credenciales TLS, conexión `verify-full` y rechazo de TCP sin TLS incluso por loopback. Probar persistencia y restauración de una fila sintética en otro destino. Usar secretos ficticios externos al contexto de build.

## Aplicación futura en Kubero TEST

| Campo | Valor candidato |
|---|---|
| Pipeline / etapa | `roomies` / `test` |
| Aplicación / imagen | `roomies-pg-tls-test` / digest publicado en GHCR, o etiqueta validada con registro del digest si el panel solo admite etiquetas |
| Puerto contenedor / Service | 5432 / 80 TCP privado en `roomies-pg-tls-test-kuberoapp` |
| Dominio que solicita Kubero | Candidato `roomies-pg-tls-test.inf.uct.cl`, confirmar disponibilidad. Sin exposición pública TCP ni acceso externo habilitado. Si el panel exige crear ingreso, confirmar con el custodio que quede cerrado antes de guardar. |
| Réplicas / salud | Una réplica, comprobaciones HTTP desactivadas |
| Volumen | Nombre candidato `roomies-pg-tls-test-data`, cuota acordada, montaje `/var/lib/postgresql/data`, `ReadWriteOnce` |
| Entorno | `POSTGRES_DB=roomies_scrum101_test`, `TLS_REQUIRED=true`. Inyectar `POSTGRES_PASSWORD`, `TLS_CERT_B64` y `TLS_KEY_B64` por el mecanismo protegido. |

Confirmar antes de crear que el cambio de imagen o configuración puede ejecutarse sin dos procesos PostgreSQL concurrentes sobre el mismo volumen. `ReadWriteOnce` limita el montaje a un nodo. Exigir parada del Pod anterior antes de arrancar un reemplazo y preservar el PVC. Nunca borrar la aplicación para volver atrás. `POSTGRES_DB` y `POSTGRES_PASSWORD` solo inicializan un volumen nuevo.

## Clientes y aceptación

Fijar `ROOMIES_RUNTIME_MODE=kubero`, `ROOMIES_DEPLOYMENT_ENV=test`, `ROOMIES_PERSISTENCE_LAYOUT=private-v1`, `ROOMIES_KUBERO_DB_HOST=roomies-pg-tls-test-kuberoapp`, `ROOMIES_KUBERO_DB_PORT=80`, `ROOMIES_KUBERO_DB_NAME=roomies_scrum101_test`, `DB_SSLMODE=verify-full` y `ROOMIES_KUBERO_DB_SSLROOTCERT=/app/certs/ca.crt` si esa es la ruta absoluta montada de la CA. Omitir `ROOMIES_LOCAL_MODE` y la excepción de TLS anterior. Cada DSN debe incluir exactamente `sslmode=verify-full&sslrootcert=/app/certs/ca.crt&gssencmode=disable`, con host, puerto, base y rol idénticos a la configuración. El validador admite el host corto terminado en letra, puerto 80 y nombre de base con guiones bajos. Mantener roles `sql_auth_users`, `sql_listado_applications`, `sql_match_conexion`, `sql_convivencia_mensajeria` y `sql_reportes` en sus dominios. El nuevo PostgreSQL no instala los roles ni el esquema de negocio por sí solo. Aprobar un procedimiento de instalación para esta identidad y nombre porque 000–062 tienen guards del laboratorio desechable.

1. Desde un cliente autorizado de la red privada, probar el Service en puerto 80. Aceptar únicamente conexión con `verify-full` y CA aprobada. Con credencial introducida por prompt o mecanismo institucional, comprobar en la propia sesión `pg_stat_ssl.ssl=true`, protocolo TLS, versión PostgreSQL `170006`, base y rol esperados, y primario. Comprobar que rechaza una CA errónea, un nombre erróneo y `sslmode=disable` con `gssencmode=disable`. Un timeout no acredita rechazo por política TLS.
2. Confirmar ausencia de acceso público TCP y de consumidores no autorizados. Registrar Service y endpoints, identidad del clúster y PVC/PV, `data_directory` y retención. Tras autorización para un reemplazo controlado, comprobar que cambia el Pod, permanece el PVC/PV y se conservan el `system_identifier` y el marcador sintético. Restaurar un respaldo sintético en otro destino y comprobar su contenido antes de aceptar la recuperación.
3. Ante fallo, mantener cerrado el ingreso y detener solo la aplicación candidata mediante el mecanismo que conserve su PVC. Si se restaura una revisión anterior, verificar que sea compatible con el mismo PGDATA y mantenga TLS obligatorio. Confirmar identidad y montaje antes de arrancar. No cambiar DSN de consumidores existentes para recuperar el servicio ni reutilizar `roomies-db-test2`. No cargar datos históricos ni activar servicios en esta fase.
