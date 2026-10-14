# Reorganización maestra y retirada del rastreo móvil — 2026-10-13

**Entrega local implementada y probada. Deploy BLOQUEADO por clave SSH en E: ausente. Producción no modificada en esta corrida.**

Web: rama `feat/super-admin-multitenant`. Android: rama existente `feat/v1.0.2`, código de versión 3 y nombre 1.0.3. Sin push. No se tocó la demo, no se enviaron WhatsApp ni comandos, ni se movieron entidades reales.

## Estado por bloque

| Bloque | Estado | Resultado |
| --- | --- | --- |
| 1. Mover sin tenant de origen | OK local | Acepta tenant_id, tenantId o ausencia de ambos. Origen nulo queda nulo en auditoría. Conserva destino activo, cuotas, permisos, historial y rollback. El modal muestra Sin empresa y la lista conserva los clientes asignados de dispositivos legacy. |
| 2. Eliminar rastreo de celulares | PARCIAL | Eliminado de web, código nativo y endpoints. Migración 014 preparada y probada aisladamente; listado y limpieza de producción pendientes por SSH. FCM para GPS se conserva. |
| 3. Ajustes por rol | OK local | Súper Admin: Mi Cuenta, Empresas, Usuarios Globales, Dispositivos Globales, Cobros, WhatsApp, Auditoría. Admin: Mi Cuenta, Mi Empresa, Clientes, Dispositivos, Cobros y Auditoría de su empresa. |
| 4. UI responsive | OK local | SettingsPage por sección/rol, componentes v2 y menú interno como bottom sheet. Chrome en 1440x1000, 375x667 y 414x896, sin errores de runtime ni scroll horizontal de página. Las tablas amplias tienen scroll interno. |
| 5. APK 1.0.3 | PARCIAL | Release firmado generado y copiado al Escritorio. versionCode 3, mismo certificado que 1.0.2, sin permisos de ubicación/foreground ni BootReceiver. Publicación y prueba en teléfono pendientes. |
| Deploy | BLOQUEADO | Solo C: y G: aparecen montados; no existe E:/Descargas/ssh-key-2026-09-01.key. SSH devuelve identidad ausente / Permission denied. No se ejecutaron migraciones ni writes remotos. |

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

### Listado y borrado de móviles en producción

**Listado no obtenido por falta de acceso SSH. No se eliminó ningún dispositivo en producción. No se interpreta la falta de listado como cero móviles existentes.**

Al reanudar, el script imprime y guarda el listado real de id/nombre/uniqueId. Hace backup fresco DB/web/sidecar antes de publicar; ejecuta 014 únicamente si el listado tiene elementos, comprobando que no cambió después del backup. Si está vacío, 014 se omite. No se reconstruyó ni restauró ninguna base de producción.

## Verificación

- Lint global y build verdes: 436 archivos UTF-8 sin errores. Después de los ajustes backend finales también se pasó lint de sus archivos.
- Backend: 47 OK, 9 omitidas por requerir configuración de integración, cero fallos. Integración ejecutada por separado.
- PostgreSQL real aislado + HTTP: 16 OK, incluyendo origen nulo, permisos/cuotas, compensación, RLS, asignación entre clientes, factura/licencia, reset+epoch, concurrencia reset/traslado y limpieza móvil sin borrar GPS ni tokens FCM.
- Android: clean, testDebugUnitTest, lintDebug y assembleRelease OK; 4 tests de origen, versión y push. aapt y apksigner confirman versión, permisos y firma compatibles.
- Chrome con fixtures ficticias en los tres tamaños: menús 7/6, usuarios, wizard de empresas, reset, mover, asignar, factura y auditoría. No se emitió ninguna petición de tracking desde la web.
- Producción pública anterior: web/server 200, billing/tenants 401 sin sesión, versión/APK 200; login y recursos en 1440/375/414 sin errores, sin credenciales ni mutaciones. No acredita publicación de estos cambios.

## APK

Archivo: `C:/Users/Miguel/Desktop/vigilateh-v1.0.3.apk`.

SHA-256: `45924594c3269fe270f144c17976421d649275057ff58b99034eb536365a18a2`.

Tamaño: 3,254,356 bytes. Android mínimo 26, target 34. Certificado SHA-256 igual a 1.0.2. app-version.json local actualizado; producción mantiene su versión anterior. Una APK ya instalada solo pierde el código nativo de tracking al instalar la actualización, no al recargar la web.

## Endpoints

Eliminados funcionalmente: POST /api/admin/register-mobile-device, GET /api/app/device-status, DELETE /api/admin/mobile-device/:userId, POST /api/app/register-device (ya ausente), GET/PATCH /api/app/tracking-config. Sin sesión BFF puede responder 401; con sesión los endpoints retirados no existen.

Nuevos:

- GET /api/admin/audit: Admin, limitado a su empresa.
- POST /api/super/users/:id/reset-password: Súper Admin.
- POST /api/admin/devices/:id/assign-client: Admin/Súper Admin, misma empresa.
- GET/POST /api/super/company-billing: Súper Admin.
- POST /api/super/company-billing/:id/pay: Súper Admin.

Actualizados: GET /api/super/users con filtro state; GET /api/super/audit con filtros/paginación; listado de dispositivos con empresa/cliente/última posición; movimiento admite origen nulo. register-push/send-push/version se conservan.

## Commits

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

## Pendientes

| Prioridad | Falta | Por qué | Acción exacta |
| --- | --- | --- | --- |
| P1 | Backup, inventario móvil y deploy | E: no montada, clave SSH ausente | Reconectar E: y verificar Test-Path E:/Descargas/ssh-key-2026-09-01.key. Después: ssh -o ClearAllForwardings=yes -o BatchMode=yes vigilateh-oracle "echo ok". Ejecutar prepare/deploy del script preparado. |
| P1 | Aplicar limpieza 014 y esquema 015 | No se tocó producción sin backup/acceso | prepare imprime inventario y guarda DB; deploy aplica 015 y solo ejecuta 014 si hay móviles. Si hay borrados, recarga Traccar para limpiar su caché, con guarda de readiness y binding local. |
| P1 | Publicar APK 1.0.3 | Sin SSH | El mismo deploy instala /opt/vigilateh-apk/vigilateh-v1.0.3.apk, cambia el symlink y comprueba hash público y metadata. |
| P2 | Prueba real de Miguel | Operaciones reales reservadas a su checklist | Tras publicar: crear empresa de prueba, ver usuarios globales, mover un usuario/dispositivo de prueba, comprobar auditoría, entrar como Admin e instalar APK 1.0.3. No se movió MOTO DT150 automáticamente. |

## Despliegue preparado, NO ejecutado

Scripts en `C:/Users/Miguel/Documents/Codex/2026-10-08/hol/work/`:

1. `python -X utf8 master_deploy.py prepare`: SSH, inventario real, APK/hash, espacio >=5 GB, backup fresco DB/web/sidecar, PGDMP/pg_restore y SHA-256 local/remoto, imagen anterior y staging. Guarda en E:/VigilaTeh-backups/deploy-master-settings-<fecha>.
2. `python -X utf8 master_deploy.py deploy`: 015, sidecar con los TRES Compose, frontend con rsync sin permisos de staging, owner/755/644/legibilidad y hashes, APK, limpieza móvil condicional y smoke 200/200/401/200/200. Rollback de web/sidecar/symlink si falla.
3. `python -X utf8 master_post_verify.py`: GPS/teléfonos/tokens contra dump fresco, 11 tablas RLS, Evolution, Firebase y APK/hash.
4. `python -X utf8 master_deploy.py rollback`: restaura web, imagen/código y symlink previos. Esquemas aditivos pueden permanecer. Un borrado móvil intencional de 014 no se revierte restaurando automáticamente toda la DB, para no sobreescribir posiciones nuevas: requiere recuperación desde el dump fresco si se decide restaurar esos datos.

Los scripts compilan en Python; aún no se validaron contra el servidor en esta entrega por SSH. No existe un backup fresco de producción de esta fase, ni se necesitó ejecutar rollback.

## Evidencia

39 capturas locales en docs/screenshots/master-settings, más login público de producción. qa.json usa datos ficticios y no acredita operaciones autenticadas reales. APK validation y production-smoke separan local de publicado.

Se conservaron todos los documentos/capturas untracked anteriores. No hay cambios pendientes de código tras los commits; los únicos pendientes funcionales dependen de acceso a producción e instalación de la APK.

Paquete privado de entrega local (NO es backup de producción): `C:/Users/Miguel/VigilaTeh-backups/delivery-master-settings-20261013-212909`. Incluye build, APK, runtime sin .env/credenciales, scripts, logs, bundles Git verificados y SHA256SUMS.
