# Reorganización maestra y retirada del rastreo móvil

**Deploy técnico completado — 2026-10-14. Web, sidecar y APK 1.0.3 publicados.**

E: reconectada, tres rutas verificadas y SSH con CONECTADO/exit 0. Se trabajó desde PowerShell; Bash se usó exclusivamente dentro del servidor Linux. Sin push y sin cambios en la demo.

## Estado por bloque

| Bloque | Estado | Resultado |
| --- | --- | --- |
| Mover sin origen | OK publicado | Origen nulo admitido, cuotas/permisos/auditoría conservados. |
| Retirada de rastreo móvil | OK publicado | Web/backend/Android sin tracking. Migración 014 aplicada y registrada; 0 móviles eliminados, conteo final cero. FCM y GPS físicos preservados. |
| Ajustes por rol | OK publicado | Súper Admin: siete secciones; Admin: seis. Usuarios/dispositivos, cobros por empresa y auditoría. |
| Responsive | OK publicado | Fixtures Chrome 1440/375/414 verificadas localmente. Login público post-deploy verificado en los tres anchos. Validación autenticada real pendiente. |
| APK 1.0.3 | OK publicada | versionCode 3, firma compatible, WebView + FCM, sin permisos de ubicación/foreground/boot. Instalación en teléfono pendiente. |
| Deploy | OK | Backups frescos, 014+015, tres Compose, permisos 755/644 y legibilidad, hashes web/APK y smoke válidos. |

## Detalle funcional

- Mover un dispositivo sin origen ya no produce source_tenant_required. No se inventa una empresa para el origen: la auditoría registra NULL. Un Admin sigue sin poder mover entre empresas.
- Usuarios Globales: nombre, email, empresa, rol, estado y último login; filtros por búsqueda/empresa/rol/estado; detalle, editar, mover, deshabilitar/reactivar y resetear contraseña temporal de 12 caracteres con Copiar. La contraseña no se guarda en auditoría y la respuesta usa no-store. El reset fuerza cambio en el primer login e invalida sesiones anteriores. Comparte el bloqueo de usuario con Mover para preservar atributos y membresía ante concurrencia.
- Dispositivos Globales: IMEI, empresa, cliente asignado, estado y última posición; búsqueda, empresa y estado; apariencia, traslado, asignar otro cliente de la misma empresa y eliminar. La reasignación conserva historial, mantiene al owner de empresa y revoca las asignaciones/enlaces espejo anteriores.
- Empresas conserva su wizard, detalle, cuotas, suspensión, reactivación y cancelación de licencia. El botón es + Nueva Empresa.
- Cobros de Súper Admin: registros internos de factura/licencia por empresa, facturado/pagado/deuda, vencimiento y registro manual de pago. No emite CFDI ni conecta una pasarela. Migración adicional 015_company_billing.sql para persistencia y RLS.
- Mi Empresa del Admin: nombre, email y teléfono editables, cuotas de usuarios/vehículos y WhatsApp propio. Clientes mantiene wizard, permisos, asignación, vigencia, cobro y eliminación; Cobros conserva recordatorios y pagos de sus clientes.
- Auditoría: acciones de empresas, usuarios, contraseña, dispositivos, traslados, asignación y facturación; filtros por fecha, empresa, tipo y ejecutor, con páginas de 100. Un Admin queda limitado a su empresa aunque altere tenantId en la URL; RLS permanece forzado.
- El menú principal conserva exactamente las seis entradas enumeradas en el documento: Mapa, Replay, Notificaciones, Reportes, Comandos y Ajustes, más Cerrar sesión. El texto del prompt dice cinco, pero enumera seis; se siguió la lista explícita. Video se conserva en Ajustes → Mi Cuenta → Video. WhatsApp está en Ajustes para Súper Admin y dentro de Mi Empresa para Admin.

## Rastreo móvil eliminado

- Web: retirada /mobile-device, enlace en Cuenta, Android ID/compartir, campos y acciones de registro móvil, selector Celular rastreado y polling. El alta de GPS físico permanece.
- Android: retirados TrackingService, BootReceiver, ConsentManager, DeviceRegistrar, librería tracker-lib, permisos de ubicación/background/foreground, flujos de consentimiento, ID, polling y control de tracking. Conservados WebView, autenticación, actualizador, FirebaseMessagingService/PushService y alertas de vehículos. Controles push legacy se ignoran y el canal antiguo de rastreo se limpia.
- Backend: retirados registro de celular, device-status y tracking-config; el alta de dispositivos rechaza mobileDevice/android- incluso por el endpoint nativo. Se conservan /api/app/register-push, unregister-push, send-push y version.
- Migración 014 selecciona exclusivamente attributes.mobileDevice=true, registra su eliminación en auditoría, revoca enlaces espejo y elimina sus relaciones FK antes del dispositivo. Conserva tokens FCM y GPS físicos.


## Migraciones e integridad

- Inventario exacto anterior a 014: `[]`. Guardado en mobile-devices-before.json del backup.
- 014 aplicada incluso con inventario vacío por instrucción de reanudación. Eliminados: 0. Conteo final de mobileDevice=true: 0. No fue necesario reiniciar Traccar al no haber borrados.
- 015_company_billing.sql aplicada y registrada: persistencia de cobros por empresa, propietario traccar y RLS forzado. Once tablas de aplicación con RLS habilitado/forzado.
- Dispositivos conservados: 3 de 3 esperados contra dump fresco, IDs contrastados. Teléfonos y tokens FCM previos sin cambios. Firebase montado.
- Comprobación adicional WhatsApp: Evolution responde HTTP 200 pero instancia vigilateh en estado `close`. La primera comprobación que exigía open falló; se documenta como pendiente P1, sin presentarla como exitosa. El contenedor Evolution lleva tres semanas activo y no se reinició ni modificó; no se dispone de una lectura inmediatamente anterior al deploy para atribuir la desconexión. No se intentó reconectar ni enviar mensajes. Las guardas de publicación, salud, permisos, DB y APK sí pasaron.
- No se enviaron WhatsApp ni comandos reales, no se movió MOTO DT150 ni otra entidad para probar.

## Backups y publicación

- Backup fresco privado: `E:/VigilaTeh-backups/deploy-master-settings-20261014-001005`.
- DB: traccar.dump (PGDMP), pg_restore --list válido, SHA-256 contrastado con servidor. web-pre.tar.gz, crm-pre.tar.gz y repo.bundle no vacíos; bundle verificado.
- Web anterior: `/opt/traccar/web.bak-20261014-001005`.
- Sidecar anterior: `/opt/vigilateh-whatsapp/crm-api.bak-20261014-001005`.
- Imagen anterior: `vigilateh-crm-pre-master-settings:20261014-001005`.
- Web nueva: 473 archivos con manifiesto SHA-256 idéntico al build. rsync --no-perms --no-owner --no-group, owner preservado, directorios 755, archivos 644 y index legible por traccar.
- Sidecar reconstruido y levantado únicamente con docker-compose.yml, docker-compose.override.yml y docker-compose.android.yml; health 200 dentro del límite de 90 segundos.
- APK: https://vigilateh.duckdns.org/apk/vigilateh-latest.apk — versionCode 3, versionName 1.0.3. SHA-256 público `45924594c3269fe270f144c17976421d649275057ff58b99034eb536365a18a2` idéntico al archivo del Escritorio. Certificado igual a 1.0.2.

## Smoke y pruebas

Smoke final: `/` 200, `/api/server` 200, `/api/super/tenants` 401, `/api/app/version` 200, `/apk/vigilateh-latest.apk` 200. Rutas protegidas de usuarios/auditoría/billing y POST move-tenant sin sesión: 401.

Lint y build repetidos antes de este deploy: verdes, 436 archivos UTF-8 sin errores. Pruebas de implementación anteriores: 47 backend OK, 9 omitidas; 16 PostgreSQL real aislado OK; Android clean/test/lint/release OK con 4 tests. Chrome local usa fixtures ficticias, sin validar telemetría/WebSocket reales. Chrome público post-deploy verifica login/recursos en 1440, 375 y 414, sin credenciales ni mutaciones. No acredita operaciones autenticadas reales.

## Endpoints

Eliminados funcionalmente: POST /api/admin/register-mobile-device, GET /api/app/device-status, DELETE /api/admin/mobile-device/:userId, POST /api/app/register-device (ya ausente), GET/PATCH /api/app/tracking-config. Sin sesión BFF puede responder 401; con sesión los endpoints retirados no existen.

Nuevos:

- GET /api/admin/audit: Admin, limitado a su empresa.
- POST /api/super/users/:id/reset-password: Súper Admin.
- POST /api/admin/devices/:id/assign-client: Admin/Súper Admin, misma empresa.
- GET/POST /api/super/company-billing: Súper Admin.
- POST /api/super/company-billing/:id/pay: Súper Admin.

Actualizados: GET /api/super/users con filtro state; GET /api/super/audit con filtros/paginación; listado de dispositivos con empresa/cliente/última posición; movimiento admite origen nulo. register-push/send-push/version se conservan.


## Commits de implementación

- c4fe2603: fix origen sin tenant.
- efb8d84b: retirar rastreo de web/backend/DB.
- 6b36edf5: Ajustes Súper Admin.
- ffffc407: Ajustes Admin.
- c0c98d16: menú principal según lista solicitada.
- 7ede9181: bottom sheet y UI por rol.
- 32daee7f: metadata APK 1.0.3.
- 60900d7b: clientes asignados de dispositivos sin empresa.
- 0902eb0a: reset y traslado serializados.
- Android 6f6b82b: retirar tracking; 35f9253: APK 1.0.3.


## Rollback disponible

`ROLLBACK-MASTER-SETTINGS.ps1` en el backup fresco restaura web, código/imagen del sidecar con los tres Compose y symlink APK anterior. Sintaxis Bash/PowerShell validada sin ejecutar la restauración. Los esquemas aditivos permanecen con RLS. No se restaura automáticamente toda la DB para evitar sobrescribir posiciones nuevas; el dump fresco permite recuperación dirigida. En esta corrida 014 no eliminó filas y no se necesitó rollback.

Scripts de ejecución y estado archivados en el backup: master_deploy.py, master_post_verify.py y master-deploy-state.json. SHA256SUMS y repo-final.bundle corresponden al cierre documental.

## Pendientes

| Prioridad | Falta | Motivo | Acción exacta |
| --- | --- | --- | --- |
| P1 | WhatsApp principal desconectado | connectionState devuelve close, HTTP 200 | Miguel: Ajustes → WhatsApp, revisar estado y reconectar mediante QR si corresponde. Después confirmar estado open. No se envió prueba ni se reinició Evolution. |
| P2 | Validación autenticada real | No se operaron entidades reales para QA | Miguel: entrar como Súper Admin y Admin, revisar Ajustes, crear empresa/usuarios/dispositivo de prueba, traslado, asignación, cobros y auditoría. No mover MOTO DT150 como prueba. |
| P2 | Instalar APK 1.0.3 y comprobar push | Requiere teléfono de Miguel | Descargar APK publicada, instalar actualización sobre 1.0.2, abrir sesión y comprobar alerta GPS habitual. La APK antigua conserva su código nativo hasta actualizarse. |

Se preservaron los documentos y capturas untracked anteriores. El paquete local delivery-master-settings-20261013-212909 conserva la entrega previa al deploy como evidencia histórica; el backup fresco de producción es el de E: indicado arriba.
