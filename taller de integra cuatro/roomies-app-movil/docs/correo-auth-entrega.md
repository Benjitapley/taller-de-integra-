# Registro y recuperación por correo

Implementación del 4 de diciembre de 2026 en la rama de preparación móvil.

El registro conserva nombre, nacimiento y contraseña. Cuando Supabase requiere confirmar el correo, la app muestra un campo para el código de 6 a 10 dígitos y permite reenviarlo. La longitud admite los ocho dígitos del proyecto compartido. La verificación usa `verifyOtp` con tipo `email`, igual que TI2. El enlace anterior de confirmación sigue llegando a `/auth/callback`.

Desde Login se puede abrir Confirmar mi correo para retomar un registro pendiente después de cerrar la app. El código solo se guarda en el estado de la pantalla. El reenvío tiene una espera de 60 segundos y también respeta los límites del proveedor.

Olvidaste tu contraseña abre `/auth/recuperar`. La app pide el correo, solicita la recuperación, verifica el código con tipo `recovery` y habilita la contraseña nueva con confirmación. La política del formulario sigue siendo la ya utilizada por el registro y Supabase aplica además la configuración real del proyecto. No consulta listas de usuarios para revelar si existe una dirección.

La sesión temporal utiliza otra instancia del SDK, con persistencia y renovación automática deshabilitadas. No se utiliza para abrir rutas privadas ni provisionar un perfil. El cambio se hace con `updateUser` después de consultar nuevamente la identidad al proveedor. Tras una respuesta correcta se intenta revocar las sesiones con alcance global y se solicita iniciar sesión. No se garantiza la revocación si esa solicitud falla después de guardar la contraseña.

## Configuración del proyecto compartido

La plantilla Confirm sign up ya muestra `{{ .Token }}`, según el correo aportado por Gustavo. Para Reset password se proporciona `supabase/email_templates/reset_password.html`. Copiarla en Authentication → Emails → Reset password y guardar. El asunto sugerido es «Recupera tu contraseña de Roomies».

La plantilla conserva `{{ .ConfirmationURL }}` para el enlace utilizado por TI2 y añade `{{ .Token }}` para ingresar el código en el teléfono. Modificar el archivo local no publica la plantilla en Supabase.

La recuperación por código funciona sin abrir enlaces. Para probar también el enlace móvil o web, agregar a Redirect URLs el destino exacto generado por `Linking.createURL("/auth/recuperar")`. En web local suele ser `http://localhost:8081/auth/recuperar`. En Expo Go depende de la dirección y puerto actuales de Metro y contiene `/--/auth/recuperar`. En un build usa el esquema registrado en app.json. Mantener los destinos actuales de TI2 y el Site URL.

La ruta móvil de recuperación acepta el flujo implícito que solicita su propio cliente. Los enlaces PKCE que solicitó TI2 deben abrirse en el mismo navegador de TI2, según su implementación. Un enlace de registro no autoriza la recuperación. Los fragmentos con tokens se retiran de la dirección web al procesarlos.

## Comprobación funcional pendiente

Usar una cuenta de prueba y un correo accesible.

1. Registrarse desde la app, introducir un código incorrecto, después el código del correo. Comprobar que solo el correcto permite entrar. Probar Reenviar código después de la espera.
2. Cerrar sesión, solicitar recuperación, copiar el código más reciente y guardar una contraseña nueva. Verificar que la anterior falla y la nueva inicia sesión.
3. Probar un código vencido o utilizado, y pedir otro. La pantalla debe permitir reintentar sin mostrar una sesión normal de recuperación.

No se enviaron correos ni se cambiaron contraseñas reales mediante las pruebas automatizadas. El 4 de diciembre Gustavo confirmó que probó la recuperación con su correo institucional, recibió el mensaje, guardó la contraseña nueva y pudo iniciar sesión. El registro nuevo con código desde la app sigue pendiente de confirmación manual. No se guardan direcciones, códigos ni enlaces del correo de prueba.

## Verificación de código

Ejecutar `npm run test:correo-auth` para las pruebas del servicio. Estas verifican tipos de OTP, rechazo antes de acreditar el correo, identidad antes de cambiar la contraseña, errores, descarte del flujo y privacidad de direcciones inexistentes. La prueba de generación de paquetes no acredita que el correo haya llegado.
