# Carga histórica de SCRUM-101 en Kubero TEST

Destino exclusivo `roomies-pg-tls-test-kuberoapp:80/roomies_scrum101_test`, PostgreSQL 17.6, clúster `7713241664464461876`, PVC `roomies-pg-tls-test-data-v2` (CephFS, 8 GiB). Mantener el ingreso cerrado y los consumidores y workers desconectados. Confirmar desde el panel o con el custodio el Service, el Pod y el PVC vigentes antes de autorizar una escritura.

El adaptador expande el manifiesto y los includes canónicos de 000–062. Sustituye los guards del clúster desechable por los del destino TCP con TLS obligatorio. Permite objetos y bases sintéticas ajenos al contrato. Una colisión de esquemas de negocio, roles reservados, triggers de eventos, sesiones cliente o transacciones preparadas en la base bloquea la ejecución. Conserva las comprobaciones de 010–062. Verificar especialmente la revocación de ACL de `PUBLIC` sobre esta base y `public`: aunque los objetos sintéticos se conservan, sus consumidores podrían perder acceso. El custodio debe identificar y aprobar ese impacto. El script no concede permisos alternativos sobre objetos ajenos.

## Resultado en Kubero TEST

La ejecución autorizada en `roomies_scrum101_test` (clúster `7713241664464461876`) terminó con `CODIGO_APPLY=0`. El verificador 062 y las seis huellas de reconciliación por clave pasaron después del COMMIT.

| Control | Evidencia confirmada |
|---|---|
| Carga histórica | 396 filas, incluidas 362 del catálogo CUT. |
| Objetos preexistentes | Checkpoint conservado con una fila y MD5 `3fd699094854e8132a58316cc81e8d6e`. |
| Match | `match_conexion.conexion=0` y `match_conexion.relacion_aceptada=0`. |
| Operaciones de imágenes | `publicacion_image_operation` conserva `Cleaned=1`, `Complete=1` y `Prepared=1`. |
| Acceso SQL | Privilegios de `PUBLIC` revocados en la base y el esquema `public`. Cinco roles de ejecución aislados por esquema, con `CONNECT` en la base y sin `CREATE`, `SUPERUSER` ni `BYPASSRLS`. |
| RLS | 27 de 27 tablas con RLS y 71 políticas. En `convivencia_mensajeria.pertenencia`, `UPDATE USING (estado = 'Activa') WITH CHECK (false)` es deliberada. Permite bloquear pertenencias activas con `SELECT … FOR SHARE` y rechaza cambios de fila por el runtime. |

### Huellas y recuperación

| Artefacto | SHA-256 |
|---|---|
| Dump histórico de Supabase, flujo descifrado | `32510c93c0d6baeadbf688c05a8af1380973aff2276f35d04beaefe837da3416` |
| Paquete histórico cifrado aprobado para Kubero TEST | `6123568f05dbe11c2670563c7effcedc735b74454e014d1dc5f96514c08da314` |
| Plan verificado del adaptador corregido con `SET LOCAL log_min_messages = 'panic'` | `99fe6df6b76a73fbfb5cd1474dc98ef1b16d2aeb55f81f3e6129a08d5a0e2ec9` |
| Respaldo previo de TEST, `database.dump.gpg` | `eba3ab0c021d0c9d06743b84d52d57fde3c2a13da5c1cd1db8175f6123633f01` |
| Respaldo previo de TEST, `globals.sql.gpg` | `571cc3ccc8fd2c769d5a1ea1bd3ea6509a12dba6443c8b815d321fb1fc839ef4` |

Los dos respaldos previos se recuperaron del almacenamiento privado con las mismas huellas y se descifraron bajo custodia. La restauración aislada en PostgreSQL 17.6 terminó con código 0. Se comprobó el propietario, las ACL y la huella del checkpoint.

El cierre cubre la instalación y carga SQL aprobadas. Quedan pendientes la integración HTTP y la habilitación de servicios y workers, la acreditación de la zona horaria histórica de Match, las pruebas dinámicas de concurrencia de Match y Convivencia y la conciliación de las imágenes históricas y de `Prepared`.

Los pasos de ejecución siguientes se conservan como registro operativo. El `apply` de este destino ya finalizó.

### Evidencia local de cierre

- **Match.** Las revisiones `5c9dc19`, `204dc07` y `1f75ca3` declaran `DateTime` sin zona y `default=datetime.utcnow`. En `1f75ca3` la ruta de creación deja la fecha al default del modelo y la ruta de respuesta actualiza el estado. El SQL versionado de corte de Sprint 2 fija UTC para `match_conexion.conexion`; su alcance es esa tabla. En la misma revisión, el fixture local de compatibilidad inserta un timestamp explícito en `haycupo.conexion`, lo que demuestra una vía alternativa de escritura, sin acreditar su uso en producción. UTC sigue siendo plausible y se usó solo como hipótesis de ensayo. Para cargar las tres filas faltan pruebas de su procedencia (revisión y ruta de escritura efectivas, auditoría o eventos con zona cotejables con las filas) y autorización específica. La exclusión del cierre integral sigue por aprobar.
- **Archivos.** Se conservan tres referencias de publicaciones y dos de perfil. El código sirve rutas `/imagenes/` desde un directorio local configurado mediante `ROOMIES_IMAGE_DIR`. La inspección previa no encontró los cinco archivos en los dos volúmenes candidatos. El inventario previo de los dos buckets registró cero objetos y los servicios históricos de Render carecían de discos persistentes al comprobarlos. Con la evidencia disponible se recuperan las referencias SQL. Para recuperar los bytes hace falta un respaldo o exportación histórica del backend efectivo, con revisión y configuración de la época confirmadas por su custodio. Cotejar tamaño, tipo, huella y vínculo antes de publicar. Si no aparece una copia, registrar la decisión formal sobre las referencias faltantes. No consta aprobada su exclusión.
- **`Prepared`.** Es un registro del plan de subida y puede preceder a una subida parcial o completa sin finalización. Su objeto planeado se debe cotejar por separado con la ruta y huella del plan, metadatos del almacenamiento y referencias SQL vigentes, bajo autorización de lectura del custodio. Si falta evidencia, conservar el estado. Reanudación y limpieza requieren una decisión específica y comprobar idempotencia; no se han ejecutado.
- **Pruebas.** 34 estáticas principales, 10 de Reportes y del adaptador, 12 estáticas del laboratorio Match y 4 de transporte aprobadas. El transporte usó GPG en la imagen Linux local `v2-nonroot` con red `none`, montaje de pruebas de solo lectura y llavero sintético temporal. El fallo anterior de arranque de GPG en Windows no se reprodujo en Linux. El comando local `plan` reprodujo la huella registrada arriba. Las 12 pruebas del laboratorio son estáticas; no acreditan carreras ni backfill dinámico.

## Impacto de PUBLIC

| Fase | Comando y alcance |
|---|---|
| 010 | `REVOKE ALL ON DATABASE roomies_scrum101_test FROM PUBLIC` tras adaptar el nombre. Retira los grants de `CONNECT`, `TEMPORARY` y cualquier `CREATE` concedido a `PUBLIC` en esta base. No cambia bases vecinas. |
| 010 | `REVOKE ALL ON SCHEMA public FROM PUBLIC`. Retira `USAGE` y cualquier `CREATE` concedido a `PUBLIC` sobre ese esquema. No cambia el contenido ni las ACL de sus tablas, secuencias o funciones. |
| 010 | `ALTER DEFAULT PRIVILEGES FOR ROLE scrum101_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC` y `... REVOKE USAGE ON TYPES FROM PUBLIC`. Afectan a objetos futuros de ese propietario en esta base. |
| 020, include Auth 001 | `REVOKE ALL` sobre `auth_users` y `auth_users.usuario`. |
| 040–041 | `REVOKE ALL` sobre `match_conexion` y `match_conexion.registrar_relacion_aceptada()`. La función también se revoca expresamente al runtime Match. |
| 050–052 | `REVOKE ALL` sobre `convivencia_mensajeria`, sus tablas y secuencias existentes en 050, `validar_cupo()`, `registrar_fin_pertenencia()`, `conversacion` y `mensaje`. |
| 060–061 | `REVOKE ALL` sobre `reportes`, `reporte`, `reporte_historial`, `outbox`, `operacion_envio` y las secuencias `reporte_id_reporte_seq` y `reporte_historial_id_actuacion_seq`. |

Los comandos de dominio afectan a objetos de nueva creación. Los dos primeros pueden impedir conexiones nuevas al destino, uso de tablas temporales o resolución de objetos en `public` a roles sintéticos que dependan de `PUBLIC`. Antes de aplicar, identificar esos consumidores y comparar sus grants directos y efectivos sobre la base y esquema. Si necesitan continuidad, el custodio puede aprobar grants explícitos mínimos a roles sintéticos nominados, por ejemplo `CONNECT` y `USAGE` donde corresponda, más los permisos de objeto estrictamente necesarios. Comprobar que esos roles estén separados de los runtimes de SCRUM-101. No restaurar privilegios a `PUBLIC` ni otorgar membresías cruzadas. Si no se pueden identificar o aislar consumidores, posponer la carga o tramitar otro destino con identidad aprobada. La revocación exige aceptación explícita incluso cuando se autoricen grants nominados.

## 1. Revisar y preparar el paquete

**Evidencia del ensayo integral local aprobado.** Restauración de 18 tablas, 6 secuencias y 411 filas. Carga de 396 filas, incluidas 362 CUT. Coincidieron las seis huellas antes y después del COMMIT y pasó el verificador 062. La reversión tardía y el rechazo por colisión quedaron comprobados. Match se excluyó y se conservó la operación `Prepared`. SHA-256 del paquete de ensayo: `eee8ab40f58901e47227cb8dedfabaabbffdde8bad2c8f61141647057b8d1b3e`. El ensayo usó un paquete y llavero de transporte temporales. Esta huella acredita el ensayo. El nuevo cifrado para Kubero tendrá una huella propia y requiere aprobación independiente.

Desde el directorio SCRUM-101, revisar la revisión propuesta y registrar el resultado de:

```text
python -B kubero_historical.py plan
```

Tras autorización para preparar datos históricos, usar el restaurado local aprobado que documenta `historical_load.py`. Confirmar en la evidencia de restauración que proviene del dump aceptado con SHA-256 `32510c93c0d6baeadbf688c05a8af1380973aff2276f35d04beaefe837da3416`. El exportador fija la identidad Docker del restaurado, usa su socket en una transacción de lectura, aplica la proyección aprobada sin Match y cifra directamente con GPG. Autorizar antes la huella del destinatario del llavero público. En PowerShell, con GPG disponible:

```powershell
$env:Path = 'C:\Program Files\GnuPG\bin;' + $env:Path
python -B kubero_historical.py export --keyring $CaptureKeyring --recipient $ApprovedFingerprint --packet $EncryptedPacket
if ($LASTEXITCODE -ne 0) { throw 'No utilizar el paquete' }
Get-FileHash -Algorithm SHA256 -LiteralPath $EncryptedPacket
```

`$EncryptedPacket` debe ser una ruta absoluta nueva fuera del worktree. Transferir solo el cifrado por el canal aprobado y transmitir su SHA-256 por el canal de aprobación. Preparar en el cliente autorizado un llavero con capacidad de descifrado mediante el procedimiento del custodio. Preferir una clave de transporte exclusiva. No montar la clave definitiva de respaldo en un pod de aplicación. Si no se puede habilitar descifrado seguro y temporal en el cliente, detenerse. El cliente necesita Python 3.10+, GPG y psql 17, sin dependencias Python nuevas. Transferir estos scripts y el manifiesto con sus SQL desde la revisión aprobada, por un montaje de solo lectura.

**Transferencia operativa sin kubectl.** Usar el [cliente temporal de descarga HTTPS](kubero-transport/README.md) una vez que el custodio confirme consola privada, aislamiento y acceso al almacenamiento aprobado. No publicar el archivo en GHCR, Git, rutas HTTP o registros. No reutilizar un pod de aplicación.

Asignar `PACKET` a la ruta remota nueva y cotejar desde ese cliente con la huella aprobada antes de descifrar:

```bash
printf '%s  %s\n' "$APPROVED_PACKET_SHA256" "$PACKET" | sha256sum -c -
```

## 2. Preflight y respaldo desde el cliente privado TEST

Configurar en un cliente autorizado dentro de la red TEST las rutas absolutas `CA` (ancla verificada por el custodio) y `PASSFILE` (libpq, modo 0600). El passfile debe contener únicamente una entrada dedicada al host, puerto 80, base y usuario `postgres` de este destino. El script valida en la sesión la identidad del clúster, el administrador, PostgreSQL, primario, puerto interno 5432 y TLS. La autenticación del servidor depende de `sslmode=verify-full` y el SAN del DNS interno.

```bash
python -B kubero_historical.py plan
python -B kubero_historical.py preflight --ca "$CA" --passfile "$PASSFILE"
python -B kubero_historical.py public-audit --ca "$CA" --passfile "$PASSFILE"
# Repetir con --role <rol> por cada consumidor aprobado por el custodio.
```

`public-audit` abre una transacción READ ONLY con el mismo guard TLS. Imprime los conteos de logins que perderían cada privilegio al quedar sin el grant de `PUBLIC`, y el detalle para los roles pedidos con `--role`. Comprobar que el número de roles pedidos y encontrados coincide. Un rol dependiente puede pertenecer a otra base o carecer de acceso por HBA, y la consulta no acredita que esté en uso. Cotejar los consumidores y sus permisos de objeto con el custodio antes de aprobar la revocación.

Revisar el inventario y aprobar la ventana exclusiva, incluidos los efectos de las ACL de `PUBLIC`. Detenerse ante discrepancias. Durante la ventana, realizar un respaldo cifrado completo de la base destino y capturar roles y grants globales sin contraseñas con `pg_dumpall --globals-only --no-role-passwords`. Usar una identidad y custodia aprobadas, sin guardar dumps claros. Ejemplo de captura de base desde Bash en el cliente privado, con variables de salida nuevas fuera del repo:

```bash
set -o pipefail
set -o noclobber
umask 077
export PGHOST=roomies-pg-tls-test-kuberoapp PGPORT=80 PGDATABASE=roomies_scrum101_test PGUSER=postgres
export PGSSLMODE=verify-full PGGSSENCMODE=disable PGSSLROOTCERT="$CA" PGPASSFILE="$PASSFILE"
unset PGHOSTADDR PGSERVICE PGOPTIONS PGPASSWORD
pg_dump -w --format=custom |
  gpg --batch --encrypt --recipient "$BACKUP_RECIPIENT" > "$BEFORE_DUMP.partial"
test "$?" -eq 0 || exit 1
pg_dumpall -w -l "$PGDATABASE" --globals-only --no-role-passwords |
  gpg --batch --encrypt --recipient "$BACKUP_RECIPIENT" > "$BEFORE_GLOBALS.partial"
test "$?" -eq 0 || exit 1
sha256sum "$BEFORE_DUMP.partial" "$BEFORE_GLOBALS.partial"
```

Con el custodio del respaldo y el llavero autorizado, verificar ambos cifrados por flujo, sin imprimir el contenido. La conversión del dump a SQL descartado comprueba lectura del archivo completo sin conexión a una base.

```bash
set -o pipefail
gpg --homedir "$BACKUP_PRIVATE_KEYRING" --decrypt "$BEFORE_DUMP.partial" |
  pg_restore --exit-on-error --file=/dev/null
test "$?" -eq 0 || exit 1
gpg --homedir "$BACKUP_PRIVATE_KEYRING" --decrypt "$BEFORE_GLOBALS.partial" > /dev/null
test "$?" -eq 0 || exit 1
```

Registrar SHA-256, inventario, identidad, hora y custodia. Aprobar una restauración en otro destino para acreditar recuperación, mediante la técnica aislada ya aprobada. El punto de recuperación incluye el estado y ACL de los objetos sintéticos de TEST. El archivo global excluye contraseñas. Su recuperación se gestiona por separado. Nunca restaurar sobre el destino en uso automáticamente.

## 3. Aplicar solo tras autorización expresa

En el mismo cliente, desde la revisión revisada y con la ventana exclusiva vigente:

```bash
python -B kubero_historical.py apply --ca "$CA" --passfile "$PASSFILE" \
  --packet "$PACKET" --keyring "$TRANSPORT_KEYRING" --packet-sha256 "$APPROVED_PACKET_SHA256" \
  --approved-plan "$APPROVED_PLAN_SHA256" --approve-public-revoke
```

El comando repite guards antes de escribir. Ejecuta la cadena y la carga en una sola transacción. Crea el propietario `scrum101_owner` sin LOGIN y los cinco logins de dominio sin contraseñas, sin membresías y con los grants/RLS canónicos. La instalación usa una sesión administrativa dedicada porque el contrato verifica el clúster y provisiona roles. No entrega su credencial a las aplicaciones. El tráfico histórico se entrega a psql por stdin y el payload se transmite mediante COPY. Confirmar con el custodio que la auditoría del cliente y del servidor no registra cargas COPY ni datos de filas. El script no imprime el contenido del paquete.

Aceptar 396 filas, incluidas 362 de CUT. Comprobar las seis proyecciones por clave, sus huellas en sesión independiente, referencias, restricciones, secuencias alineadas sin retrocesos y el verificador 062. Las tablas Match quedan vacías, sin reinterpretar fechas ni generar pares. Preservar `Prepared` y todas las referencias históricas de imágenes, incluso las ausentes.

Si psql falla o se desconecta, confirmar primero el resultado por catálogo y conteos en solo lectura. Si falla una comprobación posterior, el COMMIT anterior puede estar confirmado. Conservar datos y PVC y solicitar decisión explícita antes de restaurar o reparar. No reintentar automáticamente.

Asignar credenciales de aplicación por canal protegido en una autorización separada. Los ACL canónicos incluyen escrituras. Para abrir la integración de lectura, aplicar y verificar una política SQL de solo lectura por separado antes de activar los logins o conectar servicios. Esta carga no autoriza workers, cambios de DSN, reconciliación de imágenes ni la activación definitiva de Match.
