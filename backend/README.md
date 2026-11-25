# Membresía CNEP

La web y CNEP-APP comparten un formulario de una pantalla. El envío se guarda en Supabase como `pendiente`; WhatsApp no interviene en el registro.

## Operación

- Registro: `https://energeticos2023.github.io/cneperu/#membresia`
- App: `https://energeticos2023.github.io/CNEP-APP/#registro`
- Coordinación: `https://energeticos2023.github.io/cneperu/admin.html`
- Administrador autorizado: `energeticos.ryc@gmail.com`.
- Al aceptar, el estado pasa a `aprobado` y se registra quién decidió y cuándo. El directorio consulta al servidor cada 30 segundos y al volver a la pestaña.
- Solo se publican perfiles aprobados con autorización de publicación. El contacto nunca se devuelve en la API pública.
- Los nueve perfiles públicos anteriores se preservaron como `legacy_public`.

## Arquitectura

Proyecto Supabase `CNEP_Comunidad`, organización Energeticos, referencia `ihwxxnhonvcsofwuotcy`. Función Edge `cnep-membership`; código en `index.ts` y esquema en `schema.sql`.

RLS está habilitado sin políticas de acceso para clientes. Las tablas y funciones SQL niegan acceso a `anon` y `authenticated`; solo el servidor con `service_role` puede usarlas. Las rutas administrativas verifican el usuario en Supabase Auth y su ID en `cnep_admin`. La clave privada vive únicamente en el entorno del servidor. La clave publicable del panel no concede acceso a datos privados.

La función desactiva la comprobación JWT de la puerta de entrada para permitir inscripción y directorio públicos. Cada ruta administrativa realiza su propia autenticación y autorización. CORS admite únicamente el origen GitHub Pages de Energeticos2023.

El envío valida campos en servidor, limita tamaño, incluye un honeypot, impide teléfonos duplicados y limita altas a 12 por hora por hash de IP. No permite cambiar el estado desde el formulario. Las decisiones se guardan en una transacción con auditoría y solo pueden aplicarse una vez a solicitudes pendientes.

## Primera entrada y recuperación

La primera entrada usa un enlace privado de activación, con un token aleatorio de 256 bits guardado solo como hash en la base. Caduca a los siete días y solo sirve una vez. El enlace nunca debe publicarse en GitHub. Permite al propietario crear la contraseña sin enviar correos ni publicar credenciales. Después se entra por el panel normal.

Si se pierde la contraseña o caduca la activación, el propietario del proyecto debe restablecer el acceso desde Supabase Auth. No hay recuperación pública implementada. No se debe modificar un usuario de Auth por SQL para restablecer contraseñas.

La sesión se conserva en `sessionStorage` y se valida en servidor. Al expirar hay que volver a ingresar. El panel no se almacena en el service worker.

## Privacidad y mantenimiento

No se pide DNI ni documento de título en la inscripción inicial. La autorización de contacto y la publicación de perfil son independientes. Coordinación debe atender solicitudes de corrección o retiro desde el correo indicado en el formulario. El panel permite aceptar o rechazar; la edición de datos y el retiro se gestionan por el administrador del proyecto en Supabase.

No se envían avisos automáticos por correo o WhatsApp. El panel ofrece el contacto del solicitante para seguimiento manual. La inscripción no promete empleo ni aceptación automática.

Para cambios de servidor, desplegar el contenido de `index.ts` con `verify_jwt=false`, manteniendo las comprobaciones administrativas. Las modificaciones del esquema deben aplicarse como migraciones revisadas. `schema.sql` es el esquema inicial; no ejecutarlo de nuevo sobre producción.

Pruebas realizadas: envío e idempotencia contra API real; aislamiento de datos privados y rechazo de autoaprobación; aprobación transaccional y auditoría con reversión de prueba; formulario, manejo de errores y panel en DOM. Los datos y usuarios sintéticos de las pruebas se retiraron o revirtieron.

Verificación en Edge: envío real desde formulario móvil, registro visible, sin desbordamiento horizontal, accesos flotantes ocultos mientras se completa el formulario y panel privado sin errores JavaScript.
