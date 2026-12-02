# Panel administrativo y reportes

Implementación local en TI2. No se aplicaron cambios a Supabase ni se publicó esta versión.

El panel prioriza pendientes, casos en revisión y cerrados. Muestra los cinco pendientes más antiguos; las estadísticas generales y las publicaciones quedan como consulta secundaria. La bandeja busca número, descripción, categoría, nombres públicos y títulos, con filtros por estado, tipo y categoría. La búsqueda por nombre/título devuelve hasta 100 coincidencias de cada servicio; la consulta de perfiles conserva el límite vigente de Auth.

Cada reporte muestra denunciante (solo administración), contenido actual y bitácora de decisiones con nombres. El contenido actual no constituye una captura histórica del momento del reporte. Si no se puede recuperar, se informa y no se ofrece aplicar medidas desde ese contexto.

Estados: Pendiente → En revisión o Descartado; En revisión → Resuelto o Descartado. Resolver y descartar requieren un motivo interno de hasta 1000 caracteres. Los casos cerrados no admiten nuevas transiciones.

Ocultar/restaurar una publicación es una medida separada del estado del reporte y del arriendo. Exige motivo, confirmación y clave UUID de reintento; compara la visibilidad esperada para detectar decisiones concurrentes. La bitácora registra administrador, fecha, motivo, reporte asociado y cambio de visibilidad. El detalle muestra las últimas 50 medidas. Restaurar también se permite desde un reporte cerrado.

Una publicación oculta se excluye del catálogo, del detalle público y de nuevas postulaciones. El propietario y administradores conservan acceso al detalle; las postulaciones existentes, cupos, integrantes, tareas y conversaciones no se modifican. Resolver un reporte no oculta automáticamente contenido. Las cuentas comunes pueden enviar reportes, pero no consultar la bandeja, las notas ni las identidades de denunciantes. No se implementó suspensión de usuarios.

Antes de iniciar Listado con esta versión, aplicar su migración `007_moderacion_publicaciones.sql`. Crea tablas propias de Listado para visibilidad y auditoría; no modifica tablas de otros dominios. Los provisionadores locales que recorren las migraciones la incluyen automáticamente. Las consultas de contexto entre servicios usan el JWT interno de Reportes existente; los nombres se consultan mediante `/internal/reportes/perfiles`, firmado con la clave interna existente `REPORTES_AUTH_JWT_KEY`, sin correos ni campos personales. El buscador autenticado de personas conserva las protecciones de privacidad integradas desde main.

Verificación: PostgreSQL efímero para reversibilidad, reintentos, conflictos y conservación de postulaciones; Reportes para estados, motivos, resumen y cursores; BFF para permisos, CSRF y campos permitidos; navegador con cuentas ficticias para el recorrido completo y vista móvil. La demo conserva los reportes originales y añade un caso identificado como prueba local.

## Ajustes de alcance acordados el 2 de diciembre

Solo se crean reportes de publicaciones. La interfaz retira reportar personas, la URL anterior de reporte de cuenta devuelve 404 y BFF/API rechazan esos envíos con 422. Los registros históricos se conservan para auditoría. La administración ve una columna de visibilidad separada del estado del aviso; el propietario ve «Publicación oculta por administración» en Mis publicaciones. No se exponen notas ni denunciantes al propietario. Ocultar conserva integrantes, chat, tareas y cupos.

Los filtros de personas consultan nombre/palabra clave, edad, comuna y ocupación. El BFF traduce el ID de comuna mediante el catálogo oficial y rechaza rangos de edad invertidos. Los perfiles sin comuna/ocupación no coinciden al filtrar por esos campos. Esta implementación nueva reduce el alcance original de reportes de usuarios y no se declara equivalente a ese requisito del contrato.


## Canal Administración de Roomies

Chat muestra un canal fijo del sistema cuando la cuenta recibe su primer resultado de reporte. Solo incluye estados finales Resuelto/Descartado; no permite responder. Las decisiones y notas internas siguen en Reportes. Su outbox existente entrega una notificación idempotente a Auth/Users, que conserva los avisos y las lecturas por destinatario. El Gateway expone GET `/api/administracion/avisos` y PATCH `/api/administracion/avisos/lectura`; el BFF usa cookie HttpOnly y exige CSRF para marcar lecturas. No se crea otro microservicio ni una cuenta de administrador ficticia como emisor.

El resultado se presenta con texto fijo y número de reporte. «Resuelto» no afirma que se ocultó la publicación: ambas acciones siguen separadas. No se envían notas privadas, identidad del administrador ni datos del denunciante a otras cuentas. Los avisos anteriores también aparecen si ya estaban entregados en Auth. El estado de lectura es por mensaje, persiste al recargar y no se comparte entre usuarios. Se marca únicamente la página de mensajes cargada al abrir el canal, no los mensajes anteriores sin cargar. Chat y el canal consultan al abrir, al recuperar el foco y cada 30 segundos mientras estén visibles.

Aplicar `auth-users-service/migrations/003_administration_read.up.sql` antes de iniciar Auth/Users con esta versión. Reutiliza `AUTH_NOTIFICATIONS_CURSOR_SECRET`, ya previsto para avisos paginados. La demo local aplica la migración exclusivamente en su base desechable. Pruebas: `auth-users-service/tests/run_administration_sql.py` (PostgreSQL efímero), `frontend-next/tests/administration.test.mjs` y `administration-browser.test.mjs`.


## Registro y confirmación de correo

El registro lleva directamente a `/verificar`, conserva solo el correo en sessionStorage y muestra un formulario con correo editable, código y reenvío. Login y registro no muestran enlaces sueltos de verificación. Si Supabase rechaza un login por `email_not_confirmed`, la web lleva a la pantalla de código; un error de credenciales u origen no activa ese flujo. Tras verificar, vuelve a login con el aviso de confirmación. El reenvío usa el correo que está escrito en el formulario y respeta los límites del proveedor.

Para los correos reales, en el proyecto Supabase debe estar activado Confirm email y su plantilla Confirm sign up debe mostrar `{{ .Token }}`. La plantilla preparada es `backend/services/auth-users-service/email_templates/confirm_signup.html`; subir código a Git no cambia esa configuración del proveedor. Documentación oficial: https://supabase.com/docs/guides/auth/auth-email-templates. No se cambió la configuración del proyecto alojado durante esta implementación. El laboratorio simula el proveedor y no envía correos reales.
