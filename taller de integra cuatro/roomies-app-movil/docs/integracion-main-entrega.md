# Integración para la entrega del 4 de diciembre de 2026

La integración combina las historias de `main` (`5471bb4`) y `dev-movil` (`c415ff8`).

## Decisiones de integración

- Se conserva íntegra la carpeta `taller-de-integra-dos` de main, junto con los workflows, archivos raíz y configuración de TI2. La comparación de esos archivos contra main no presenta cambios.
- El móvil utiliza la versión de dev-movil para publicaciones, búsquedas, postulaciones, arriendo, chat, tareas, perfil, fotos, reportes, administrador y autenticación.
- Se conservan de main las pantallas de notificaciones, personas y conexiones y sus auxiliares. Los accesos quedan protegidos por sesión y disponibles desde Perfil.
- El perfil público conserva la presentación de dev-movil cuando se abre desde una búsqueda. Si se abre únicamente con un ID, consulta el perfil mediante el flujo de main. Se conserva la solicitud de conexión y se ajusta Reportar persona a la ruta actual de creación de reportes.
- Los enlaces anteriores de Mis publicaciones, postulantes y formulario de tareas redirigen a las pantallas vigentes. La antigua ruta de arriendo lleva al arriendo actual, cuyo acceso vuelve a comprobar el servicio.
- Las implementaciones antiguas de publicaciones, reportes y tareas quedan sustituidas por los flujos actuales y sus pruebas. Ambas historias permanecen en Git.
- Se mantiene el archivo de dependencias corregido y Expo 57.0.34 de dev-movil.

La fusión se prepara desde main y conserva su árbol fuera de la carpeta móvil. Dentro del móvil se incorpora dev-movil y se reconcilian las funciones exclusivas anteriores. Esta decisión evita que las eliminaciones y movimientos de TI2 en la rama móvil retiren el backend o la web de main.

## Comprobaciones

- Las 323 pruebas móviles pasan, incluyendo permisos de rutas privadas, paginación, HTTP, perfil, fotos, reportes, administrador, correo, arriendos, convivencia, chat y tareas.
- TypeScript y lint finalizan sin errores.
- La exportación completa de web, Android e iOS finaliza correctamente.
- No hay pull requests abiertos en el repositorio al revisar la integración.
- La comparación de TI2, workflows y archivos raíz con el main de partida no presenta cambios.

Las pruebas automatizadas usan dobles y servidores locales de contrato. No confirman todos los recorridos en un teléfono. Gustavo confirmó el 4 de diciembre que probó la recuperación con su correo institucional, recibió el mensaje, guardó la contraseña nueva y pudo iniciar sesión. No se registran el correo, el código ni el enlace de recuperación. La verificación por código de un registro nuevo desde la app sigue pendiente de confirmación manual.

La publicación del código en main no publica automáticamente una aplicación móvil ni solicita el despliegue de las imágenes TEST. Los workflows conservados se ejecutan manualmente o desde sus ramas de despliegue.
