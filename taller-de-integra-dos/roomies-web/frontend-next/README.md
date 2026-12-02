# ¿Hay cupo? — frontend Next.js

Next.js sirve las pantallas de Roomies. Las operaciones privadas pasan por los
adaptadores de servidor de Next.js hacia el Gateway y los servicios FastAPI.
La sesión web usa cookies HttpOnly. Supabase Auth gestiona registro, correo y sesión.

## Desarrollo

Desde el directorio de Roomies Web, preparar el Gateway y sus servicios mediante
`docker-compose.local.yml`. Su configuración de identidad y base local se define
en el Compose. Para ejecutar Next.js fuera de Docker:

```powershell
cd frontend-next
npm ci
npm run dev -- --port 3000
```

Usar `.env.example` como referencia para configurar `.env.local`.
`FASTAPI_ORIGIN` y `WEB_AUTH_FASTAPI_ORIGIN` apuntan al Gateway. Si se usa el
Compose, el Gateway expuesto en el host escucha en el puerto 8010.
`WEB_AUTH_ORIGIN` debe coincidir con el origen público exacto de Next.js.
Las variables de autenticación y de transporte pertenecen al servidor.

### Cuenta y perfil · SCRUM-111

Para probar el contrato común, configurar `WEB_AUTH_PROVIDER=supabase` y
`WEB_PROFILE_CONTRACT=v1` en el servidor de Next.js. El Gateway debe publicar
`GET/POST/PATCH /api/usuarios/me` y `PUT /api/usuarios/me/foto` (contrato de
microservicios v1.0, secciones 2 y 3.2, y backlog TI2 v1.4, sección 13).
La sesión se conserva en cookies HttpOnly. El BFF envía al Gateway el token de
Supabase y mantiene separadas la edición de datos y la subida de foto.
El Gateway también sirve las rutas públicas del catálogo geográfico
`/api/regiones` y `/api/regiones/{id}/comunas`.

Usar `npm run test:supabase-auth` y `npm run test:profile` para probar el
adaptador con respuestas de prueba. Una vez disponible SCRUM-94, validar en
el entorno compartido el registro, la confirmación, el cambio entre cuentas
y el reemplazo de foto tras cerrar y reabrir sesión. Hasta entonces, la
configuración existente de desarrollo sigue usando su contrato local.

La integración con SCRUM-94 usa por defecto `WEB_PROFILE_CONTRACT=local-v1`
con Supabase, para coincidir con el servicio desplegado en Render. Consulta y
guarda en `/local/v1/perfil` y crea el perfil en
`/local/v1/perfil/inicializacion`. Esta transición acepta el DTO publicado por
Valderrama y conserva sus campos y límites. La edad siempre se consulta como
dato de solo lectura. Si Listado no responde, el perfil sigue disponible sin
inventar un total de publicaciones.

Cuando estén publicados los aliases `/api/v1/perfil`, se puede configurar
`WEB_PROFILE_CONTRACT=existing`. La inicialización y la consulta usan ese mismo
prefijo. Seleccionar la versión según las rutas publicadas por el servicio;
no se reintenta automáticamente contra otra ruta ante una credencial rechazada.

La ruta separada de fotografía y Supabase Storage del contrato v2 permanecen
condicionadas a su publicación en Auth/Users y Gateway. En la transición,
la foto viaja en el formulario multipart a Auth/Users y conserva el
almacenamiento configurado por ese servicio. Para acreditar Storage, repetir
la prueba con el modo v1 y comprobar la foto en otra sesión y después del
redeploy. Las pruebas con archivos temporales locales solo acreditan la carga
en el contrato de transición.

`npm run test:profile-http` ejecuta el BFF contra el router FastAPI de SCRUM-94
en localhost, con identidad y repositorio de perfiles de prueba y archivos
temporales. Comprueba edición, carga y lectura de imagen, aislamiento entre
dos cuentas y conservación de la foto anterior tras rechazar un archivo.
En Windows utiliza `.venv/Scripts/python.exe` del repositorio. Se puede
seleccionar otro intérprete con `ROOMIES_TEST_PYTHON`; debe tener instaladas
las dependencias de Auth/Users. Esta prueba no verifica Supabase Cloud,
PostgreSQL ni la durabilidad del almacenamiento de producción.

## Rutas

| Ruta | Función |
| --- | --- |
| `/`, `/registro`, `/verificar` | Acceso, registro y confirmación de correo |
| `/recuperar-contrasena`, `/restablecer-contrasena` | Recuperación de contraseña |
| `/inicio`, `/inicio?vista=personas` | Descubrir arriendos y personas |
| `/publicar`, `/publicaciones/{id}` | Crear y consultar un aviso |
| `/mis-publicaciones`, `/editar-publicacion?id=…` | Gestionar avisos propios |
| `/postulantes/{id}`, `/mis-postulaciones` | Gestionar postulaciones |
| `/perfil`, `/mis-conexiones`, `/admin` | Perfil, conexiones y administración de consulta |

`/crear` redirige a `/publicar`. Las páginas privadas comparten la validación de
sesión de `(app)/layout.tsx`. Para autenticación desde el navegador se usa
`/web-api/auth/*`. Los rewrites de datos e imágenes siguen en `next.config.ts`.

## Organización y comprobaciones

- `src/app/` contiene rutas, layouts y los handlers `web-api`.
- `src/features/` contiene las pantallas y estados de cada área.
- `src/components/` contiene los componentes compartidos.
- `src/lib/` contiene los adaptadores de servidor y el transporte HTTP.

Ejecutar `npm run lint`, `npm run typecheck`, `npm run build` y
`npm run test:proxy`. El último comando levanta Next.js y un upstream HTTP de
prueba para comprobar la sesión, las rutas activas y el proxy.

Para revisar el recorrido principal, consultar la
[guía de QA](../docs/endpoint/manual-testing-auth-publicaciones.md).
Las [pruebas históricas](../tests/e2e/README.md) documentan el entorno aislado
de FastAPI y PostgreSQL usado en Sprint 2.

## Producción en Kubero TEST

Construir desde `frontend-next` con Docker y fijar el Gateway público en el
build. Los rewrites quedan en el artefacto. Un cambio de destino requiere un
build nuevo.

```powershell
$Gateway = 'https://roomies-gateway-test.inf.uct.cl'
docker build --platform linux/amd64 --build-arg "FASTAPI_ORIGIN=$Gateway" -t roomies-web-test:local .
if ($LASTEXITCODE -ne 0) { throw 'Falló el build' }
docker run --rm -d --name roomies-web-smoke -p 127.0.0.1:13000:3000 roomies-web-test:local
if ($LASTEXITCODE -ne 0) { throw 'Falló el arranque' }
Invoke-RestMethod http://127.0.0.1:13000/health
docker stop roomies-web-smoke
```

En la aplicación `roomies-web-test`, usar el puerto 3000 y la sonda
`GET /health`. La sonda comprueba que Next responde. Validar aparte DNS,
TLS y salida al Gateway y al proyecto Supabase. Servir por HTTPS y fijar
`WEB_AUTH_ORIGIN` al origen público exacto cuando esté confirmado.
Configurar las variables de ejecución indicadas en `.env.example` desde
Kubero. No pasar la clave de recuperación ni las credenciales por argumentos
de build. Si hay varias réplicas, compartir el secreto de recuperación.

Con el custodio de Supabase, agregar las dos URLs HTTPS exactas del host
confirmado a la lista permitida, preservando las de Expo.

- `https://<host-confirmado>/web-api/auth/confirmar`
- `https://<host-confirmado>/web-api/auth/recuperacion-callback`

Comprobar las plantillas de correo, la preservación de cookies y cabeceras
de origen, y que los logs del ingress omitan las queries sensibles de
los callbacks. Probar registro, confirmación, login, renovación, logout y
recuperación con cuentas de prueba. Confirmación y recuperación deben volver
al mismo navegador que inició el flujo. Mantener el acceso controlado hasta
que esos recorridos pasen.

Después de la autorización de publicación, ejecutar el workflow manual
**Roomies Web TEST image** en la referencia que contiene la revisión aprobada.
El workflow construye solo este contexto y publica
`ghcr.io/<owner>/roomies-web-test:sha-<sha-completo>`. Verificar el SHA OCI,
confirmar que Kubero tiene acceso de descarga y seleccionar el digest del
resumen del workflow. Verificar que la plataforma de los nodos admite
`linux/amd64`. Conservar el digest anterior para rollback.
