# Ajustes de convivencia web

Estos cambios posteriores a Sprint 3 reemplazan el seguimiento personal de reportes descrito en SCRUM-95/113/115.

- Chat ofrece Contactos y Mi arriendo. Solicitudes recibidas aparece cuando la cuenta tiene publicaciones de Arrendador; Mis postulaciones conserva su entrada del menú principal.
- Mi arriendo consulta primero la pertenencia residente. Si no existe, muestra los arriendos de las publicaciones propias como tarjetas con su título y ocupación. Responsable, residentes y controles aparecen al abrir Ver integrantes. El dueño no ocupa cupos ni obtiene acceso a conversaciones o tareas.
- Los nombres de integrantes se consultan en Auth/Users únicamente después de autorizar la consulta en Convivencia. Una caída de perfiles mantiene disponible la lista con su identificación de respaldo.
- El primer residente incorporado es el responsable inicial. Solo el dueño del aviso puede cambiarlo por otro residente activo. Todos los residentes pueden crear tareas sin asignado, para cualquiera; solo el responsable puede asignarlas y reasignarlas. Solo quien tiene asignada una tarea puede completarla. La API aplica los permisos además de la interfaz.
- El tablero de tareas se muestra dentro del hogar, con filtro y paginación. Mantiene la ruta independiente para enlaces existentes.
- Crear y editar reutilizan los mismos campos, límites y carga de fotografías. Editar permite revisar la combinación de fotografías conservadas y nuevas antes de guardar.
- Se mantiene el envío de reportes desde publicaciones y personas autorizadas, sin historial personal en menú ni Perfil. Los reportes son confidenciales frente a otros usuarios; el administrador conserva los antecedentes y la trazabilidad. No se promete anonimato frente a administración.
- `GET /web-api/reportes` devuelve 403. El endpoint heredado `GET /api/reportes/mios` exige administrador. La revisión se realiza en `GET /api/admin/reportes` y su panel, con los permisos administrativos existentes.
- Inicio recupera Personas con búsqueda por nombre o palabra clave y filtros de edad, comuna y ocupación, sin calificación. Los nombres abren perfiles públicos y la acción principal envía solicitudes o abre el chat de una conexión aceptada.
- Contactos tiene Chats y Solicitudes; esta última contiene Recibidas, Enviadas y Aceptadas. `GET/POST /conexiones/{id}/mensajes` autoriza únicamente a los dos participantes de una conexión actualmente aceptada. Los mensajes se guardan en Match, se paginan de 50 en 50 y usan UUID del cliente para evitar duplicados en reintentos. Una cuenta ajena, pendiente o con conexión eliminada no puede leer ni enviar.

Migraciones nuevas: `convivencia-mensajeria-service/migrations/010_responsable.up.sql` y `match-conexion-service/migrations/002_mensajes.up.sql`. Aplicar antes de iniciar las versiones nuevas. En esta demo se aplicaron solo a PostgreSQL desechable; no se modificó Supabase ni se desplegaron cambios.

Validación: compilación y tipos de Next, lint, pruebas de envío y moderación, suite SQL de Convivencia y Reportes, navegador con cuatro cuentas ficticias. Se preservaron las incorporaciones del usuario en la demo local; se agregó una tarea ficticia para comprobar la colaboración de un residente distinto del responsable.
