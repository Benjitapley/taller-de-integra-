# SCRUM-116: ejecución inicial de QA

**Fecha:** 25/11/2026
**Rama:** `SCRUM-116-Validar-el-recorrido-web-y-la-persistencia-de-extremo-a-extremo`
**Base revisada:** `dev-web` remoto, `1a7fd9a`
**Alcance de esta ejecución:** pruebas locales aisladas; sin llamadas de la aplicación a servicios externos.

## Resultado

La suite `tests/e2e/run_e2e.py` levantó PostgreSQL desechable, FastAPI, Next.js y SMTP local, y ejecutó Edge headless. No leyó `.env*`, no usó Supabase/Render/Vercel y el navegador registró **0 solicitudes externas**. La limpieza final confirmó cierre de procesos y eliminación de la aplicación de prueba, la base y las credenciales efímeras.

Resultado repetible de esa suite: **23/25 comprobaciones**. Pasaron registro, confirmación sintética por código, reenvío capturado por SMTP local, login, cookie HttpOnly, perfil, control de sesión y pruebas negativas de autenticación. Dos comprobaciones agotaron el timeout del navegador:

- `Next publication list keeps session and separates accounts`
- `native Next creation, detail, edit and close preserve Arrendador and history`

La investigación posterior identificó que ambas esperan contratos/etiquetas anteriores a `dev-web`:

- La primera esperaba que una interfaz con cursor leyera el contrato de arreglo del backend anterior que levanta `tests/e2e/backend_server.py` (`backend/main`). El servicio Listado actual responde páginas `{items, siguiente_cursor}` y la interfaz consume ese cursor. Este timeout **no demuestra un defecto del Listado actual**; demuestra que esa suite mezcla la app actual con un backend obsoleto.
- La segunda espera el antiguo campo combinado `Región y comuna`; el formulario actual expone controles separados `Región` y `Comuna de La Araucanía`. Es un selector obsoleto en el test E2E.

La suite queda **23/25, no aprobada** hasta alinear su backend y sus selectores; sus dos fallos no se cuentan como defectos confirmados del producto. Tampoco demuestra login Supabase real.

La ejecución actual de `tests/integration/run_c03.py --web --reports` terminó con código 0 y **11 grupos de comprobaciones aprobados**. Levantó Gateway, Auth/Users, Listado, Convivencia, Reportes, Next/BFF y PostgreSQL desechable. Comprobó cupo concurrente, permisos, recuperación después de reiniciar el servicio, publicación/perfil en Next y reportes SQL paginados con bitácora. Se registraron cortes de conexión esperados al inducir fallas; el runner los documenta y finalizó correctamente. La primera ejecución restringida anterior no llegó al producto y no se toma como resultado.

## Alcance que todavía no está aceptado

La ficha Sprint 3 exige recorrer con Gateway y servicios del candidato: registro/perfil, publicación con dos cupos, dos postulaciones, aceptación, Mi arriendo, chat, tarea, retiro y reporte resuelto; comprobar permisos, actor ajeno/retirado, último cupo, error de API, nota interna y persistencia tras reinicio. También exige probar imágenes de perfil/publicación en más de un navegador y compartir la repetición móvil con TI4.

La C03 aprobada usa proveedor de identidad y Storage sintéticos, PostgreSQL local desechable y no recorre chat, tareas ni retiro. No prueba Supabase real, ni persistencia real de imágenes entre reinicios/navegadores, ni el candidato desplegado. Por tanto, SCRUM-116 **sigue en curso**. Para cerrar la suite antigua hay que reemplazar su backend E2E por los servicios actuales y actualizar el selector del formulario; para aceptación completa faltan además convivencia, retiro y las comprobaciones reales autorizadas de Auth/Storage e imágenes.

## Limpieza

Se eliminaron cuatro directorios ignorados `.proxy-test-*` antiguos, que eran copias generadas por las suites web. Se verificó que no eran junctions ni la aplicación activa. El `frontend-next/` sin seguimiento que existe en la raíz del repositorio se conservó intacto.

No se modificaron cuentas/datos compartidos, `.env*`, asignaciones Jira, ramas remotas ni despliegues.

## Actualización de la ejecución integrada — 29/11/2026

La ejecución inicial anterior queda como antecedente. Se volvió a correr el candidato local después de conectar chat, tareas, el retiro de integrantes y el motivo de postulación. La primera corrida completa pasó C03, SCRUM-111, SCRUM-116, SCRUM-114 y D02. Tras ampliar SCRUM-116 con la prueba de retiro por el dueño, se repitió web-only con reportes y volvió a pasar.

```text
tests/integration/run_c03.py --web --reports
PASS: C03 completo (admisión, permisos, concurrencia, idempotencia, recuperación y reinicio)
PASS: SCRUM-111, SCRUM-116, SCRUM-114 y D02 web; código de salida 0

tests/integration/run_c03.py --web --web-only --reports
PASS: admisión, permisos, mismo arriendo y replay idempotente
PASS: SCRUM-111 (cuenta, perfil, sesión y fotos)
PASS: SCRUM-116 (dos residentes, chat, tareas, retiro exclusivo del arrendador, revocación de acceso y reinicio de Convivencia)
PASS: SCRUM-114 (43 reportes, paginación, permisos, historial y concurrencia)
PASS: D02 web; código de salida 0
```

La corrida comprobó también el nuevo flujo de postulación: el motivo se conserva y se lee desde ambas cuentas, el aviso de un cupo incorpora un residente y el arrendador no aparece en la tabla de integrantes ni consume capacidad. La cuenta del arrendador pudo retirar a una persona incorporada; una cuenta ajena recibió `403`, y la persona retirada perdió acceso al chat y a las tareas mientras el residente restante conservó el arriendo.

Validación web adicional: `npm run typecheck`, `npm run lint`, `npm run build:isolated` y `npm run test:applications` (13/13) terminaron con código 0. `git diff --check` se repitió antes de preparar el PR.

## Límite para el cierre remoto

La cobertura integrada usa PostgreSQL real desechable y servicios reales del candidato local; el proveedor de identidad y Storage son simulados. Esto acredita el recorrido local y sus reinicios, pero no valida Supabase/Storage reales, varios navegadores con objetos duraderos ni el candidato desplegado en Kubernetes. SCRUM-116 queda lista para revisión/integración en `dev-web`; el visto bueno final de entorno debe adjuntarse después del despliegue de prueba y la repetición de Auth, imágenes y persistencia. No se cambió el estado de Jira.

## Verificación después del rebase — 29/11/2026

Se actualizó la rama de trabajo sobre `dev-web` (`7f5b452`, SCRUM-123) para quitar los conflictos de la comparación. El frontend del proyecto está incluido en el commit; quedaron fuera del control de versiones la carpeta suelta `frontend-next/` de la raíz y `tests/integration/browser_full.cjs`, ambos sin seguimiento. No se fusionó la rama a `dev-web` ni a `main`.

Después del rebase se verificó el frontend actual: `npm run typecheck`, `npm run lint`, `npm run build:isolated`, `npm run test:applications` (13/13) y `npm run test:publications` (24/24) finalizaron correctamente; `git diff --check` quedó limpio. El build aislado reportó que Next detectó varios lockfiles y eligió el lockfile de la raíz, pero compiló y generó todas las rutas sin error.

La rama remota de SCRUM-116 quedó actualizada y está un commit por delante de `dev-web`, lista para que el equipo revise y fusione. La aceptación de Auth/Storage reales y Kubernetes sigue pendiente del despliegue de prueba descrito arriba.
