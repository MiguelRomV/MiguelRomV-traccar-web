# Panel Súper Admin y UX móvil — 2026-10-13

**Implementación local terminada; deploy BLOQUEADO por acceso SSH. Producción no modificada.**

Rama web: `feat/super-admin-multitenant`. Android: `feat/v1.0.2`. No se hizo push, no se movieron usuarios o dispositivos reales, no se enviaron comandos ni mensajes.

## Estado

| Mejora | Estado | Resultado |
| --- | --- | --- |
| 1. Mi dispositivo móvil | PARCIAL | Web: estados sin registrar/activo/detenido, información de empresa y registro, ID secundario, detener/reactivar y acceso desde Cuenta. Código nativo corregido y probado; requiere futura APK para eliminar la redirección repetida de la versión instalada. |
| 2. Menú y usuarios consolidados | OK local | Seis secciones globales y Cerrar sesión. Empresas/Cobro/Video/WhatsApp dentro de Ajustes. Empresas conserva su flujo; pestañas Usuarios y Auditoría, filtros, detalle, edición, registro móvil y traslado. |
| 3. Movimientos y auditoría | OK local | Traslado con cuotas, autorización Súper Admin, cambio de grupo y ambos atributos tenant_id/tenantId, revocación de permisos y enlaces espejo, historial conservado y auditoría con RLS. |
| Publicación | BLOQUEADO | E: no está montada y SSH apunta a una clave de esa unidad. No se ejecutaron backups remotos, migración ni deploy. |

## Cambios y protección de datos

- Un móvil trasladado solo pierde su asignación anterior y recibe revocación de rastreo cuando existe push; polling conserva el respaldo. Puede reasignarse al usuario de destino reutilizando el mismo dispositivo.
- Un usuario trasladado conserva sus dispositivos; sus registros de facturación, push, acceso e historial de comandos pasan al ámbito correspondiente. Se eliminan relaciones de permisos del origen y se invalidan sesiones/cachés afectadas.
- Owners y Súper Admin no se pueden trasladar mediante Mover usuario. Dispositivos con propiedad inconsistente o móviles compartidos provocan rechazo.
- Una falla durante la operación revierte la transacción SQL y compensa los cambios efectuados en Traccar. Fallo de compensación devuelve `move_rollback_failed` y exige revisión.
- Migración `013_audit_log.sql`: propietario traccar, RLS habilitado y forzado; registra movimientos, creación/eliminación de dispositivos y suspensión/reactivación de empresas.
- Solo se aplicó 013 en PostgreSQL aislado `vigilateh-mega-pg`. La base de producción conserva su esquema anterior.

## Validación

- `npm run lint`: OK, cero advertencias; 433 archivos UTF-8 sin errores.
- `npm run build`: OK; build/index.html generado.
- Backend: 53 pruebas OK, 6 omitidas por requerir configuración de integración; cero fallos. Integración se ejecutó por separado.
- PostgreSQL real + HTTP aislados: 13 pruebas OK. Incluyen cuotas, traslado de usuario/dispositivo, fallo de permisos y compensación, aislamiento del origen, revocación de enlaces espejo, RLS de auditoría y reasignación móvil sin duplicados.
- Chrome local con respuestas ficticias: 1440, 375 y 414 px; cero errores de runtime. Formularios, filtros, registro, edición, payload de traslado y estados móviles. Estas capturas NO acreditan operaciones autenticadas en producción.
- Android: `testDebugUnitTest lintDebug` OK con JDK de Android Studio. 9 tests, incluidos 3 de política de aviso. No se generó APK de release.
- Producción pública: web 200, server 200, billing 401. Login y recursos revisados a 1440/375/414 sin errores ni mutaciones. Son comprobaciones de la versión que ya estaba publicada.
- APK Desktop sin cambios: SHA-256 `1f4b938adf11fbf474745aecc3b18e37ba6c092f96d211c4e60774d08576a199`.

## Endpoints nuevos

| Método | Ruta | Acceso |
| --- | --- | --- |
| GET | /api/super/users?search=&tenantId=&role=&mobile=&offset= | Súper Admin, 20 por página |
| GET | /api/super/audit | Súper Admin, últimos 100 |
| POST | /api/super/users/:id/move-tenant | Súper Admin, `{targetTenantId}` |
| POST | /api/super/devices/:id/move-tenant | Súper Admin, `{targetTenantId}` |

`GET /api/app/device-status` ahora añade deviceName, tenantName y registeredAt. Se reutiliza `POST /api/admin/register-mobile-device` para el registro desde Usuarios; admite adoptar un móvil sin asignación de la misma empresa.

## Commits

- Web `49864f61`: Mi dispositivo móvil.
- Web `2c7a3960`: menú y Ajustes.
- Web `3ac36549`: usuarios consolidados.
- Web `f26deb72`: movimientos y auditoría.
- Android `eea20b7`: aviso una vez por sesión y metadatos; fuente únicamente.

## Capturas

Carpeta `docs/screenshots/super-panel/`. Datos QA ficticios en settings/users/move-user/move-device/register-mobile/audit/mobile-unregistered/mobile-active/mobile-stopped, cada uno en 1440/375/414. `production-*` muestra únicamente login público de la versión anterior. `qa.json`, `production-public-qa.json` y `production-smoke.json` contienen los resultados automatizados.

## Pendientes para Miguel

| Prioridad | Falta | Causa | Acción exacta |
| --- | --- | --- | --- |
| P1 | Backup remoto y deploy web/sidecar/013 | Clave SSH no disponible: `E:/Descargas/ssh-key-2026-09-01.key`; `Permission denied (publickey,gssapi-keyex,gssapi-with-mic)` | Reconectar la unidad E: con la clave, o configurar la ruta real en el Host vigilateh-oracle de .ssh/config. Verificar `ssh -o ClearAllForwardings=yes -o BatchMode=yes vigilateh-oracle "echo ok"`. Después ejecutar el flujo preparado con backups antes de aplicar. |
| P1 | Eliminar aviso/redirección nativa repetida en la APK instalada | MainActivity anterior navega a /mobile-device; actualizar solo la web no modifica Kotlin | En una fase de APK autorizada, compilar y publicar nueva versión desde commit Android eea20b7 con el mismo signing; instalarla. No se reconstruyó en esta entrega por la instrucción expresa. |
| P2 | Validación real de panel y traslados | Deploy pendiente y no se hicieron cambios de prueba a entidades reales | Tras publicar: login Súper Admin, Usuarios, mover un usuario no owner y un dispositivo de prueba, comprobar permisos, historial y Auditoría. Verificar móvil registrado/no registrado. |

No hay rollback que ejecutar ahora: producción no se modificó. Se preservaron todos los documentos y capturas untracked anteriores.

## Flujo preparado, NO ejecutado

`C:/Users/Miguel/Documents/Codex/2026-10-08/hol/work/panel_deploy.py`:

1. `python -X utf8 panel_deploy.py prepare`: backup remoto web+sidecar+DB, descarga privada, PGDMP/pg_restore, staging allowlist y manifiestos SHA-256. Configurado para guardar en `C:/Users/Miguel/VigilaTeh-backups/deploy-super-panel-<fecha>` porque E: está ausente.
2. `python -X utf8 panel_deploy.py deploy`: migración 013, build/up con los TRES compose files, readiness 90s, comprobación Firebase, rsync sin permisos de staging, owner y modos 755/644, legibilidad por traccar, igualdad de SHA de todos los archivos y smoke. Rollback automático ante fallo.
3. `python -X utf8 panel_post_verify.py`: compara teléfonos y número de dispositivos contra el dump fresco, 10 tablas con RLS forzado, Evolution open, Firebase y APK sin cambios.
4. `python -X utf8 panel_deploy.py rollback`: restaura web, código e imagen anteriores con los tres compose. La tabla 013 aditiva puede permanecer; no desactiva RLS.

Estos scripts aún no están validados contra el servidor en esta entrega; revisar las guardas y capturar backups antes de reanudar. No reutilizan backups de otra fase. No se guarda ni imprime ninguna credencial en el reporte.

Paquete local de entrega (NO es backup de producción): `C:/Users/Miguel/VigilaTeh-backups/delivery-super-panel-20261013-101803`. Incluye build, runtime sin .env/credenciales, logs, bundles Git verificados y SHA256SUMS. El script de deploy aún requiere acceso SSH y crea sus propios backups frescos.
