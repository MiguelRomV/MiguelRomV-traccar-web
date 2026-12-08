# Panel Súper Admin y UX móvil — 2026-10-13

**Deploy técnico completado. Web y sidecar publicados, migración 013 aplicada y smoke en verde. Validación funcional con cuentas reales pendiente de Miguel.**

Rama web: `feat/super-admin-multitenant`. Android: `feat/v1.0.2`. No se hizo push, no se movieron usuarios o dispositivos reales, no se enviaron comandos ni mensajes.

## Estado

| Mejora | Estado | Resultado |
| --- | --- | --- |
| 1. Mi dispositivo móvil | PARCIAL | Web: estados sin registrar/activo/detenido, información de empresa y registro, ID secundario, detener/reactivar y acceso desde Cuenta. Código nativo corregido y probado; requiere futura APK para eliminar la redirección repetida de la versión instalada. |
| 2. Menú y usuarios consolidados | OK publicado | Seis secciones globales y Cerrar sesión. Empresas/Cobro/Video/WhatsApp dentro de Ajustes. Empresas conserva su flujo; pestañas Usuarios y Auditoría, filtros, detalle, edición, registro móvil y traslado. |
| 3. Movimientos y auditoría | OK publicado | Traslado con cuotas, autorización Súper Admin, cambio de grupo y ambos atributos tenant_id/tenantId, revocación de permisos y enlaces espejo, historial conservado y auditoría con RLS. |
| Publicación | OK | Disco E: reconectado por Miguel, SSH verificado, backups frescos, 013 y deploy con tres Compose. |

## Cambios y protección de datos

- Un móvil trasladado solo pierde su asignación anterior y recibe revocación de rastreo cuando existe push; polling conserva el respaldo. Puede reasignarse al usuario de destino reutilizando el mismo dispositivo.
- Un usuario trasladado conserva sus dispositivos; sus registros de facturación, push, acceso e historial de comandos pasan al ámbito correspondiente. Se eliminan relaciones de permisos del origen y se invalidan sesiones/cachés afectadas.
- Owners y Súper Admin no se pueden trasladar mediante Mover usuario. Dispositivos con propiedad inconsistente o móviles compartidos provocan rechazo.
- Una falla durante la operación revierte la transacción SQL y compensa los cambios efectuados en Traccar. Fallo de compensación devuelve `move_rollback_failed` y exige revisión.
- Migración `013_audit_log.sql`: propietario traccar, RLS habilitado y forzado; registra movimientos, creación/eliminación de dispositivos y suspensión/reactivación de empresas.
- 013 aplicada en PostgreSQL aislado y producción. Registro schema_migrations verificado; tc_audit_log pertenece a traccar, RLS habilitado y forzado. Diez tablas de aplicación mantienen RLS forzado.

## Validación

- `npm run lint`: OK, cero advertencias; 433 archivos UTF-8 sin errores.
- `npm run build`: OK; build/index.html generado.
- Backend: 53 pruebas OK, 6 omitidas por requerir configuración de integración; cero fallos. Integración se ejecutó por separado.
- PostgreSQL real + HTTP aislados: 13 pruebas OK. Incluyen cuotas, traslado de usuario/dispositivo, fallo de permisos y compensación, aislamiento del origen, revocación de enlaces espejo, RLS de auditoría y reasignación móvil sin duplicados.
- Chrome local con respuestas ficticias: 1440, 375 y 414 px; cero errores de runtime. Formularios, filtros, registro, edición, payload de traslado y estados móviles. Estas capturas NO acreditan operaciones autenticadas en producción.
- Android: `testDebugUnitTest lintDebug` OK con JDK de Android Studio. 9 tests, incluidos 3 de política de aviso. No se generó APK de release.
- Producción pública: web 200, server 200, billing 401. Login y recursos revisados a 1440/375/414 sin errores ni mutaciones. Repetidas después de este deploy; comprueban la versión nueva publicada, sin sesión ni operaciones reales.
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

Carpeta `docs/screenshots/super-panel/`. Datos QA ficticios en settings/users/move-user/move-device/register-mobile/audit/mobile-unregistered/mobile-active/mobile-stopped, cada uno en 1440/375/414. `production-*` muestra únicamente login público después de este deploy. `qa.json`, `production-public-qa.json` y `production-smoke.json` contienen los resultados automatizados.

## Pendientes para Miguel

| Prioridad | Falta | Causa | Acción exacta |
| --- | --- | --- | --- |
| P1 | Eliminar aviso/redirección nativa repetida en la APK instalada | MainActivity anterior navega a /mobile-device; actualizar solo la web no modifica Kotlin | En una fase de APK autorizada, compilar y publicar nueva versión desde commit Android eea20b7 con el mismo signing; instalarla. No se reconstruyó en esta entrega por la instrucción expresa. |
| P2 | Validación real de panel y traslados | No se hicieron cambios de prueba a entidades reales | Tras publicar: login Súper Admin, Usuarios, mover un usuario no owner y un dispositivo de prueba, comprobar permisos, historial y Auditoría. Verificar móvil registrado/no registrado. |

No se necesitó rollback. Está disponible la restauración exacta de web, código e imagen anteriores. Se preservaron todos los documentos y capturas untracked anteriores.

## Flujo ejecutado y rollback disponible

`C:/Users/Miguel/Documents/Codex/2026-10-08/hol/work/panel_deploy.py`:

1. `python -X utf8 panel_deploy.py prepare`: backup remoto web+sidecar+DB, descarga privada, PGDMP/pg_restore, staging allowlist y manifiestos SHA-256. Configurado para guardar en `E:/VigilaTeh-backups/deploy-super-panel-20261013-114901`. Los SHA-256 de DB/web/sidecar se compararon entre servidor y descarga antes de publicar.
2. `python -X utf8 panel_deploy.py deploy`: migración 013, build/up con los TRES compose files, readiness 90s, comprobación Firebase, rsync sin permisos de staging, owner y modos 755/644, legibilidad por traccar, igualdad de SHA de todos los archivos y smoke. Rollback automático ante fallo.
3. `python -X utf8 panel_post_verify.py`: compara teléfonos y número de dispositivos contra el dump fresco, 10 tablas con RLS forzado, Evolution open, Firebase y APK sin cambios.
4. `python -X utf8 panel_deploy.py rollback`: restaura web, código e imagen anteriores con los tres compose. La tabla 013 aditiva puede permanecer; no desactiva RLS.

Prepare/deploy/post_verify ejecutados con éxito. El rollback se validó sintácticamente sin ejecutarlo. No se reutilizaron backups de otra fase. No se guarda ni imprime ninguna credencial en el reporte.

Paquete local de entrega (NO es backup de producción): `C:/Users/Miguel/VigilaTeh-backups/delivery-super-panel-20261013-101803`. Incluye build, runtime sin .env/credenciales, logs, bundles Git verificados y SHA256SUMS. Ese paquete conserva la entrega anterior al deploy como evidencia histórica; el backup fresco de producción está en E:.

## Cierre del deploy — 2026-10-13

- Bloqueo SSH resuelto al reconectar E:; no se cambió la configuración SSH.
- Backup fresco: `E:/VigilaTeh-backups/deploy-super-panel-20261013-114901`, dump PGDMP, pg_restore --list y SHA-256 verificados. Incluye web/sidecar antes del deploy e imagen Docker anterior etiquetada.
- Web anterior: `/opt/traccar/web.bak-20261013-114901`.
- Sidecar anterior: `/opt/vigilateh-whatsapp/crm-api.bak-20261013-114901`.
- Imagen anterior: `vigilateh-crm-pre-super-panel:20261013-114901`.
- Publicados 472 archivos; manifiesto SHA-256 idéntico al build local, directorios 755, archivos 644, owner conservado y index legible por traccar.
- Smoke: `/` 200, `/api/server` 200, `/api/super/users` 401, `/api/super/audit` 401, `/api/app/device-status` 401, `/api/billing/kpis` 401, `/api/app/version` 200, POST move-tenant sin sesión 401.
- Conservados los 3 dispositivos existentes y todos los teléfonos según comparación con el dump fresco. No se movió ninguna entidad real.
- Evolution principal open, Firebase montado y APK 1.0.2/hash sin cambios. No se envió WhatsApp ni comando de prueba.
- Chrome de producción post-deploy: login/recursos en 1440/375/414 sin errores. Comprobaciones autenticadas y movimientos reales quedan para Miguel.
- Resta pendiente la futura APK para activar el cambio nativo de MainActivity; la web actualizada ya se hereda al recargar. Sin push.

Para restaurar esta fase, ejecutar `ROLLBACK-SUPER-PANEL.ps1` desde el backup fresco. Restaura web/código/imagen con los tres Compose; no elimina datos ni desactiva RLS. La migración aditiva 013 puede permanecer sin uso. Sintaxis de rollback comprobada, restauración no ejecutada.
