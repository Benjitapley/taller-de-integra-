# SCRUM-103 · Identidad de servicio y recuperación durable

Fuente proporcionada por el equipo: *Roomies_Backlog_TI2_Sprint3_v1.4.pdf*, pp. 18–19.
S3R-B05, bloque 2, P0. Dependencias S3R-B01, S3R-B02 y S3R-A01. Trazabilidad
NFR-01/02/13, contrato §§1.3 y 8, y equivalencia v1.0 S3-B06/S3-B09.
Se exige JWT de servicio con emisor, audiencia y expiración de hasta 60 s,
Idempotency-Key o event_key y timeouts. El actor original se conserva donde
corresponde. Los comandos internos requieren identidad de servicio. La entrega
debe incluir ejemplos, pruebas reutilizables y evidencia sanitizada.
[Jira SCRUM-103](https://alu-team-wgo3vx0z.atlassian.net/browse/SCRUM-103)

## Contrato y matriz

| Emisor → receptor | Rutas o finalidad | Configuración compartida por el par | Tiempo por fase |
|---|---|---|---|
| Listado → Convivencia | POST `/internal/incorporaciones` | `LISTADO_CONVIVENCIA_JWT_KEY` | 5 s |
| Convivencia → Listado | GET propietario, POST reserva, PUT confirmación, DELETE liberación, PUT ambas proyecciones de ocupación | `CONVIVENCIA_LISTADO_JWT_KEY` | 3 s |
| Convivencia → Auth | GET habilitación y POST aviso de salida | `CONVIVENCIA_AUTH_JWT_KEY` | 3 s |
| Listado → Auth | POST aviso canónico. La ruta heredada recibe JWT y la misma clave de evento | `LISTADO_AUTH_JWT_KEY` | 3 s |
| Reportes → Auth | POST aviso de moderación | `REPORTES_AUTH_JWT_KEY` | 3 s |
| Reportes → Listado, Match, Convivencia | GET propietario reportable y relaciones históricas | `REPORTES_LISTADO_JWT_KEY`, `REPORTES_MATCH_JWT_KEY`, `REPORTES_CONVIVENCIA_JWT_KEY` respectivamente | 3 s por consulta |
| Listado, Match, Convivencia, Reportes → Auth | GET `/internal/v1/identidad`, resolución del actor de la sesión | Bearer de usuario, sujeto verificado por ambos extremos | 5 s |
| Match o Listado → Auth, Match o Auth → Listado | GET de perfiles, publicaciones y ubicación de catálogo público | Proyección pública según el contrato de catálogo | 3–5 s |
| Gateway → servicios | Rutas públicas y resumen administrativo permitido | Bearer de usuario cuando procede, rol admin comprobado por cada receptor del resumen | Límites propios de Gateway |

`iss` y `aud` usan los identificadores `auth-users`, `listado-applications`,
`convivencia-mensajeria`, `match-conexion` y `reportes`. Cada par usa una
clave distinta en sus dos backends. En el receptor, el código fija emisor,
audiencia y clave. HS256, `iat` y `exp` enteros, audiencia estricta, vida
positiva y de hasta 60 s. Las solicitudes con credencial ausente reciben 401,
las credenciales inválidas reciben 403 y los fallos de configuración se
tratan como indisponibilidad. El token de sesión se usa para resolver identidad.
En F01, Listado verifica y persiste el actor propietario con la intención
original. Convivencia verifica el usuario que se incorporará y su reserva.
El token de sesión queda fuera de los comandos privados.

Ejemplo reproducible desde el backend con una clave sintética:

```python
import os
from uuid import UUID
from backend.service_runtime.reporting_security import service_token

os.environ["LISTADO_CONVIVENCIA_JWT_KEY"] = "fixture-b05-solo-ensayos-locales-000000"
operation = UUID("5684d915-1c21-441f-8d79-84bfca83f010")
token = service_token("listado-applications", "convivencia-mensajeria",
                      "LISTADO_CONVIVENCIA_JWT_KEY")
headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": str(operation)}
```

La política de destino permite loopback explícito, los aliases Docker
declarados por el cliente y los DNS internos versionados de Kubero TEST.
Kubero TEST se limita a estos destinos privados. En modo `supabase` y en
Kubero fuera de TEST se preserva HTTPS cuando el origen completo está
configurado explícitamente en la variable de upstream correspondiente.
El origen sale de configuración operativa, sin credenciales, rutas, query o
fragmentos. Las llamadas privadas no siguen redirecciones. El contrato
particular de [incorporación](contracts/incorporacion.md) conserva DTO,
recibos y transiciones e incorpora la identidad exigida por B05.

## Recuperación e idempotencia

- Una invocación HTTP tiene un intento y los timeouts de la matriz. No hay
  reintentos inmediatos de escrituras. Los timeouts síncronos de HTTPX son por
  fase y no forman un cronómetro total para una cadena de servicios.
- Las entregas durables conservan la intención, reserva, recibo, UUID, clave de
  evento y contenido. Cada invocación puede emitir un JWT vigente, con el
  mismo identificador de correlación. Los lotes existentes conservan sus
  límites. La programación durable no tiene un máximo global de entregas.
- Transporte, timeout, 408/425/429, 5xx y respuesta inválida se difieren
  15 s. Rechazos de autenticación, autorización, conflicto desconocido,
  otros rechazos HTTP y configuración incompleta se difieren 300 s para dejar
  margen de corrección operativa. Nunca se confirma entrega por esos fallos.
  Tras corregir configuración, el worker reanuda al vencer el intervalo.
  Los rechazos de negocio conocidos de F01 mantienen su compensación y
  semántica definitiva. Una credencial rechazada no se convierte en
  rechazo definitivo de la postulación.
- Ocupación usa el ID durable de retiro o expulsión como UUID. Listado
  registra clave, publicación, versión y contenido normalizado en la misma
  transacción del cambio. El replay exacto evita otra escritura. Una clave
  o versión registrada con datos distintos devuelve 409. Una proyección
  antigua no retrocede ni cierra por versión anterior. El cierre de la
  expulsión conserva la regla existente de finalizar cuando el conteo es
  cero. Las proyecciones históricas carecen de un registro de contenido
  anterior a la migración.

## Kubero · procedimiento para una futura ejecución autorizada

1. Registrar revisión y digest de cada imagen, verificar los DNS privados,
   identificar las migraciones aplicadas y tomar un respaldo según el
   procedimiento operativo. Coordinar una ventana con pausa de tráfico de
   negocio y de los workers emisores mientras se reemplazan los receptores.
   Reiniciar el conjunto con credenciales coherentes antes de reabrir tráfico.
2. Preparar las imágenes de Auth/Users, Listado, Convivencia y Reportes.
   Reconstruir Match para alinear su copia del runtime compartido. La imagen
   del Gateway no necesita cambios para B05. Vincular digests con el SHA
   final del PR antes de desplegar.
3. Provisionar `LISTADO_CONVIVENCIA_JWT_KEY` y
   `CONVIVENCIA_LISTADO_JWT_KEY` solo en Listado y Convivencia.
   Verificar del lado de ambos pares las claves existentes
   `CONVIVENCIA_AUTH_JWT_KEY` y `LISTADO_AUTH_JWT_KEY`, además de las
   cuatro claves de Reportes indicadas en la matriz. Configurar
   `CONVIVENCIA_CURSOR_SECRET` solo en Convivencia. El cambio de clave
   invalida cursores anteriores de miembros y conversaciones.
4. Una vez aprobadas, aplicar las migraciones aditivas
   [Listado 005](../backend/services/listado-applications-service/migrations/005_ocupacion_evento.sql)
   y [Convivencia 008](../backend/services/convivencia-mensajeria-service/migrations/008_b05_reentrega.up.sql).
   Verificar ACL con los roles dedicados. Mantener el ingreso privado.
5. En la ventana, actualizar Auth, Listado y Convivencia como unidad de
   compatibilidad. Arrancar primero Auth y comprobar ambos extremos del
   intercambio Listado–Convivencia antes de reabrir tráfico. A continuación
   actualizar Reportes y alinear Match. Esperar que las reentregas pendientes
   vuelvan a ser elegibles tras la corrección de credenciales.
6. Verificar rechazo de rutas privadas en Gateway, un F01 completo con
   `id_arriendo` visible y un aviso deduplicado. Revisar pendientes y
   evidencias sanitizadas. Retirar `ROOMIES_INTERNAL_TOKEN` de los servicios
   al cerrar la ventana de reversión. El código nuevo no lo acepta.
7. Si falla un control, mantener el tráfico pausado y revertir en conjunto
   las imágenes y su configuración a los digests y valores anteriores
   mediante el almacén de secretos. Conservar migraciones aditivas y datos
   durables. Conciliar pendientes y consumidores antes de reabrir. No revertir
   ni borrar tablas de operaciones para deshacer una imagen.

## Evidencia y aceptación

Base local `69c56d6e9b005915b13b09d8c9b88e56c1d47a89`, rama
`SCRUM-103-Asegurar-llamadas-internas-y-reintentos`. Destino propuesto
`dev-web`. PR pendiente de creación por el usuario.

| Criterio | Evidencia local |
|---|---|
| Servicio autenticado y secretos backend | Verificador compartido, rutas migradas y matriz de pares. |
| Expirado, audiencia incorrecta, emisor ajeno, firma incorrecta, token de usuario | Casos de incorporación del runner HTTP de Convivencia. |
| Ruta interna inaccesible públicamente | Suites del Gateway con lista permitida y transporte simulado. La verificación TEST queda pendiente. |
| Mutaciones correlacionadas y sin reintento ciego | Pruebas de reservas, incorporación, ocupación y avisos, y evidencia de recuperación. |
| Comandos, revisión, entorno y enlace | Resultados de ejecución abajo y enlace Jira. El SHA de la implementación y el enlace PR dependen del futuro commit y PR. |


Pruebas locales en Windows, Python 3.13.3, PostgreSQL 18.1 desechable
y datos ficticios de Temuco. Comandos relativos a `roomies-web`, con el
entorno virtual de Gateway o de servicios según corresponda. Gateway usó
pytest 9.2.0 frente al pin 8.3.5. Convivencia usó pytest 9.1.1 frente al
pin 9.2.0. Se reutilizaron dependencias locales. Gateway emitió avisos por
identificadores OpenAPI duplicados. Los demás avisos de pytest corresponden
a la deprecación de `httpx` con Starlette TestClient.

| Área | Comando | Aprobadas | Fallidas | Omitidas | Avisos | Tiempo pytest |
|---|---|---:|---:|---:|---:|---:|
| Runtime | `python -B -m pytest -q -ra -p no:cacheprovider backend/local_stack/test_runtime.py` | 205 | 0 | 0 | 0 | 0,77 s |
| Gateway | `python -I -B backend/api-gateway/tests/run_isolated.py -ra` | 218 | 0 | 0 | 4 | 3,70 s |
| Auth | `python -I -B backend/services/auth-users-service/tests/run_isolated.py -ra` | 171 | 0 | 2 | 1 | 4,42 s |
| Auth SQL opt-in | `python -B -m pytest -q -ra -p no:cacheprovider` sobre los dos casos omitidos | 2 | 0 | 0 | 1 | 2,25 s |
| Listado | `python -I -B backend/services/listado-applications-service/tests/run_isolated.py -ra` | 90 | 0 | 0 | 1 | 57,31 s |
| Match | `python -B -m pytest -q -ra -p no:cacheprovider backend/local_stack/test_match.py`, con `PYTHONPATH` del servicio | 8 | 0 | 0 | 0 | 0,36 s |
| Convivencia | `python -I -B backend/services/convivencia-mensajeria-service/tests/run_isolated.py -ra` | 137 | 0 | 0 | 1 | 61,02 s |
| Reportes | `python -I -B backend/services/reportes-service/tests/run_isolated.py -ra` | 13 | 0 | 0 | 1 | 7,39 s |
| Puertos Listado, adicional | `python -B -m pytest -q -ra -p no:cacheprovider backend/local_stack/test_listado.py`, con `PYTHONPATH` del servicio | 40 | 0 | 0 | 0 | 1,53 s |

Los casos opt-in de Auth son `test_postgres_persists_profiles_idempotently_and_isolates_users`
y `test_profile_http_get_and_patch_use_local_postgres_with_test_identity`.
El runner sin red los omite por diseño. Se ejecutaron después con las
banderas de integración y un clúster nuevo limitado a loopback, en dos
bases creadas para el ensayo. Total comparable con Fase 2
**844 aprobadas y 0 fallidas**, frente a 826 aprobadas y 1 fallida.
Los casos adicionales de puertos se cuentan aparte.

- `python -B tests/integration/run_c03.py` · **PASS**, cuatro servicios HTTP
  separados, PostgreSQL real desechable e identidad externa simulada.
  Pérdida de respuesta después del commit, reinicio de Listado, replay con
  la misma UUID, una pertenencia y consulta del `id_arriendo` en el listado
  real. También pasaron último cupo, concurrencia y confirmación interrumpida.
- `python -B tests/integration/run_c03.py --departures` · **PASS**, cuatro
  servicios separados. Caída de Listado, reinicio de Convivencia, un aviso
  durable, retiros concurrentes, cierre y rechazo de proyección antigua.
- `git diff --check` · salida 0. Sin operaciones Git de escritura.

## Fase 5 · Permisos y compatibilidad de migración

Listado 005 concede a `sql_listado_applications` solo `SELECT` y `UPDATE`
sobre `outbox.proximo_intento`, dentro de la transacción que crea la columna.
La ACL 034 y sus políticas RLS se conservan. Convivencia 008 conserva los
grants de 007. La ACL efectiva de Kubero queda pendiente de comprobación
operativa autorizada.

Ambas migraciones usan `CURRENT_TIMESTAMP` como default inicial. Las filas
históricas pendientes resultan elegibles al terminar la migración, las
enviadas conservan su estado y los inserts previos que omiten la columna
siguen funcionando. El cálculo de diferimientos conserva `clock_timestamp()`
y las esperas de 15 y 300 s. El DDL sigue necesitando una ventana de bloqueo
para `ALTER TABLE`.

La regresión `test_b05_migration_acl.py` reproduce el DDL histórico del
outbox de Listado y el bloque de ACL 034, aplica el DDL previo de Convivencia
y usa conexiones separadas con los roles dedicados. Verifica estados y
contenido históricos, RLS activa para Listado, rechazo entre dominios,
diferimientos y acuse, UUID y clave de evento estables, replay sin
duplicados y rechazo de contenido distinto. El `pg_relation_filenode`
de ambos outboxes se conservó al aplicar las migraciones, incluida la
ejecución en PostgreSQL 17.6 con filas preexistentes.

En PostgreSQL **17.6 (Debian 17.6-2.pgdg13+1)**, imagen local oficial
`postgres:17.6` ejecutada en un contenedor desechable limitado a loopback,
`python -B -m pytest -q -ra -p no:cacheprovider backend/services/listado-applications-service/tests/test_b05_migration_acl.py`
dio **2 aprobadas en 0,84 s**. La suite completa de Listado incorporó los
mismos casos sobre PostgreSQL **18.1**, binario local x86_64 Windows.

| Regresión de fase 5 | Resultado | Tiempo pytest |
|---|---|---:|
| Service Runtime | 205 aprobadas | 0,92 s |
| Listado completo | 92 aprobadas, 1 aviso | 64,90 s |
| Convivencia completa | 137 aprobadas, 1 aviso | 68,79 s |
| ACL focalizada en 18.1, runner de Listado con `-k b05_migration_acl` | 2 aprobadas, 90 deseleccionadas por filtro, 1 aviso | 3,24 s |

Los avisos son de Starlette TestClient. Los casos ACL en 18.1 ya están
incluidos en las 92 pruebas de Listado. El runtime compartido no cambió
en esta corrección.

- `python -B tests/integration/run_c03.py` · **PASS** en PostgreSQL 18.1.
  Incluye pérdida de respuesta, recuperación tras reinicio y `id_arriendo` visible.
- `python -B tests/integration/run_c03.py --departures` · **PASS** en
  PostgreSQL 18.1. Incluye recuperación del aviso, revocación y cierre.
- `git diff --check` · salida 0. Worktree con cambios locales, índice vacío.

**Dictamen:** apto para integrar hacia `dev-web`. El despliegue en Kubero
requiere autorización, cotejo de ACL efectiva y la ventana coordinada
descrita en este documento.

## Descripción propuesta de PR hacia dev-web

**SCRUM-103 · Autenticar llamadas internas y recuperar entregas idempotentes**

- Migra la autorización interna estática a JWT por par y conserva el actor,
  los DTO y las operaciones persistidas de F01.
- Aplica la política privada de destinos en Kubero TEST, normaliza errores
  de dependencia y diferencia fallos de entrega en los workers.
- Usa UUID durable en ocupación y registra el contenido para replay y
  detección de conflictos.
- Incluye migraciones aditivas, configuración necesaria y procedimiento de
  actualización y rollback. Validación ejecutada en local desechable.
  La comprobación de Kubero debe acompañar el despliegue autorizado.
