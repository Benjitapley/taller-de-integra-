# Cliente temporal privado para SCRUM-101

La [guía de despliegue UCT, sección App Interna](https://benjaminespinozafk.github.io/kubero-uct-docs/despliegue.html) describe contenedores sin HTTP y advierte que el formulario exige un dominio aun para una app interna. No acredita un modo worker sin ingress ni que el dominio pueda omitirse en la instalación real. Preferir worker privado si el panel permite una réplica y consola sin ingress. Si exige crear un dominio con ingress, detenerse hasta que el custodio confirme que puede impedirlo o autorice expresamente una app sin listener con ingress aislado o restringido a un CIDR autorizado. Un dominio obligatorio no autoriza publicar un receptor. Confirmar las restricciones reales usando el panel y, si no muestra evidencia suficiente, con el custodio. [Controles de redes de Kubero UCT](https://benjaminespinozafk.github.io/kubero-uct-docs/extras/redes.html)

## Crear solo después de autorización

1. Publicar una imagen de herramientas sin secretos desde el directorio SCRUM-101. Con el propietario GHCR autorizado, usar una etiqueta nueva y registrar el digest. El contexto está delimitado por `Dockerfile.dockerignore`. El contenedor solo queda a la espera. No arranca PostgreSQL, HTTP, descarga, migraciones ni workers.

   ```powershell
   $image = "ghcr.io/$($env:ROOMIES_GHCR_OWNER)/roomies-scrum101-transport:v2-nonroot"
   docker build -f kubero-transport/Dockerfile -t $image .
   if ($LASTEXITCODE -ne 0) { throw 'Fallo de build' }
   docker push $image
   if ($LASTEXITCODE -ne 0) { throw 'Fallo de publicación' }
   docker buildx imagetools inspect $image
   ```

2. En el pipeline `roomies`, etapa `test`, crear `roomies-scrum101-transport-test` con el digest verificado, una sola réplica del tipo autorizado, cero réplicas de cualquier otro tipo, healthchecks HTTP desactivados, sin autodeploy, PVC, Secrets ni variables con credenciales. Si el formulario pide un puerto en el caso excepcional anterior, reservar `8080` sin listener y verificar que no exista ruta pública útil ni TCP público. Confirmar consola autorizada e interactiva, salida HTTPS al almacenamiento aprobado, DNS privado hacia `roomies-pg-tls-test-kuberoapp:80` y `/dev/shm` como tmpfs escribible. Limitar el acceso a la consola y las rutas de egreso. Si uno de estos controles falta, no cargar claves ni paquetes.

## Generar destinatario y transferir

En la consola autorizada del cliente, ejecutar:

```bash
set +x
test "$(id -u):$(id -g)" = 10001:10001 || exit 1
awk '/^Uid:/{uid=$3} /^Gid:/{gid=$3} END{exit !(uid==10001 && gid==10001)}' /proc/1/status || exit 1
umask 077
test "$(stat -f -c %T /dev/shm)" = tmpfs || exit 1
WORK=$(mktemp -d /dev/shm/scrum101.XXXXXXXX) || exit 1
export WORK
mkdir -m 700 "$WORK/gpg" || exit 1
gpg --no-options --homedir "$WORK/gpg" --batch --pinentry-mode loopback \
  --passphrase '' --quick-generate-key 'SCRUM-101 TEST transport' rsa3072 encr 1d || exit 1
gpg --no-options --homedir "$WORK/gpg" --fingerprint 'SCRUM-101 TEST transport'
gpg --no-options --homedir "$WORK/gpg" --armor --export 'SCRUM-101 TEST transport'
```

La clave privada efímera queda en RAM, bajo un usuario no root y un directorio de modo 0700. Su aislamiento depende del acceso restringido a la consola y al Pod. Solo exportar la clave **pública**. Cotejar la huella por el canal del custodio, importarla en un llavero público dedicado en la estación de origen y ejecutar el paso `export` del runbook. No copiar el llavero de respaldo.

Subir el paquete cifrado a un único objeto en almacenamiento privado aprobado. Emitir una URL temporal GET de solo lectura para ese objeto, sin listado ni escritura y con caducidad corta. La URL se pega en el prompt oculto. No usar argumento de proceso, variable de Kubero ni terminal con grabación de entrada sin aprobación del custodio. En la consola:

```bash
python3 -B /opt/scrum101/transport.py pull --host "$APPROVED_STORAGE_HOST" \
  --sha256 "$APPROVED_PACKET_SHA256" --directory "$WORK"
```

El cliente valida HTTPS y el nombre del servidor con las CA de sistema, rechaza redirecciones y exige el SHA-256 antes de aceptar `$WORK/historical.gpg`. El almacenamiento debe ofrecer su URL final con un certificado de confianza y sin proxy requerido. Comparar la huella con el valor aprobado por canal separado. Ante error, no aplicar. Ante pérdida del Pod o de la clave, generar otra clave y cifrar un paquete nuevo con una huella nueva. No intentar recuperar la clave original desde Kubero.

## Preflight y recuperación

Copiar la **CA pública PostgreSQL** aprobada a `$WORK/postgres-ca.crt` y ejecutar `printf '%s  %s\n' "$APPROVED_CA_SHA256" "$WORK/postgres-ca.crt" | sha256sum -c -`. Obtener la huella por un canal separado. Proveer un passfile temporal 0600 con una única entrada para el destino autorizado al custodio. No reutilizar secretos de otros pods. Puede usarse este prompt local en la consola autorizada:

```bash
python3 - <<'PY'
import getpass
import os
from pathlib import Path
import warnings
warnings.simplefilter("error", getpass.GetPassWarning)
password = getpass.getpass("Contraseña autorizada de PostgreSQL (oculta): ")
if not password or any(c in password for c in "\r\n"):
    raise SystemExit("Contraseña no admisible")
password = password.replace("\\", "\\\\").replace(":", "\\:")
path = Path(os.environ["WORK"]) / "pgpass"
with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w") as output:
    output.write("roomies-pg-tls-test-kuberoapp:80:roomies_scrum101_test:postgres:" + password + "\n")
PY
export CA="$WORK/postgres-ca.crt" PASSFILE="$WORK/pgpass"
export PACKET="$WORK/historical.gpg" TRANSPORT_KEYRING="$WORK/gpg"
cd /opt/scrum101
python3 -B kubero_historical.py preflight --ca "$CA" --passfile "$PASSFILE"
python3 -B kubero_historical.py public-audit --ca "$CA" --passfile "$PASSFILE"
```

El adaptador fuerza `sslmode=verify-full`; si DNS, TLS o la identidad SQL fallan, detenerse. El paquete permanece cifrado durante el preflight. Solo el `apply` manual y autorizado lo descifra en memoria, tras validar plan, respaldo, paquete y decisión sobre `PUBLIC`. Si la consola se desconecta con resultado de COMMIT ambiguo, seguir la inspección de lectura del runbook y conservar el Pod hasta que el custodio cierre el incidente. Revocar la URL temporal y retirar el objeto y el cliente temporal al finalizar, según la autorización de limpieza. No limpiar ni restaurar automáticamente el PostgreSQL existente.
