# Creación de dispositivos — web y WebView

Entrega técnica publicada el 2026-10-13. Rama `feat/super-admin-multitenant`. APK y repo Android sin cambios: el nuevo frontend se hereda al recargar/reabrir la aplicación.

## Fases

| Fase | Estado | Resultado |
| --- | --- | --- |
| 1 — Botón | OK | Nuevo dispositivo en Ajustes → Dispositivos para Súper Admin, Admin y Manager. Viewer sin acceso. Manager tiene acceso a esta vista, sin habilitar Usuarios ni Cobro. |
| 2 — Modal | OK | Formulario completo, 13 tipos, 7 colores, cinco tamaños y preview. Validación de nombre, identificador, teléfono y notas; chequeo de duplicado al salir del campo y antes de guardar; cuota previa. Bottom sheet móvil con scroll y acciones visibles. |
| 3 — Backend | OK | Roles del BFF, cuota transaccional, unicidad, asignación/grupo del tenant, scope Manager, compensación y compatibilidad con registro móvil. |
| 4 — Deploy | OK | Backup fresco, sidecar/web publicados, Firebase preservado, permisos y manifiesto SHA correctos, smoke verde. |
| 5 — Verificación | PARCIAL | Chrome local y producción pública verificados. Sesión autenticada de producción y alta de un vehículo real quedan pendientes para Miguel, conforme al checklist del prompt. |

## Comportamiento y seguridad

- Nombre obligatorio hasta 60 caracteres; IMEI físico alfanumérico de 8–20 caracteres. Android ID de 16 hexadecimales, normalizado a `android-{id}`.
- `vehicleType`, `vehicleColor`, `vehicleSize`, teléfono, modelo y notas se guardan en Traccar. Se conserva `tenant_id` usado por el sistema y también el alias `tenantId` pedido; ambos provienen del servidor. `createdBy` se toma de la sesión, nunca del payload del cliente.
- Súper Admin puede elegir empresa y cualquier usuario de ella. La API admite `tenantId`, infiere el tenant del usuario asignado o usa el tenant propio cuando no hay ninguno. Rechaza combinaciones empresa/usuario/grupo inconsistentes.
- Admin sólo su empresa. Manager sólo su empresa y, para asignar, su propia cuenta o usuarios vinculados por `tc_user_user`. La API no acepta roles suministrados por el cliente.
- Sin cliente asignado: se otorga permiso al owner de la empresa, no al Manager que lo creó. Los Admin de esa empresa conservan acceso. El Manager no recibe el dispositivo sin asignación en su listado.
- Cuota comprobada otra vez en backend, con bloqueo de la fila del tenant. Unicidad protegida con bloqueo por identificador y la restricción de la DB. Respuesta de cuota: HTTP 400, `{error:"quota_devices_exceeded",used,max}`; duplicado: 409.
- Si falla la asignación nativa, se elimina el dispositivo recién creado. Una notificación fallida después del commit no elimina una creación válida.
- Celular asignado: se agrega `tc_app_device_registrations`, permiso del usuario y aviso `device_registered`; el endpoint de estado usado por la APK lo reconoce. Consentimiento y permisos de Android siguen siendo necesarios.
- Celular sin cliente: se permite crearlo según el campo opcional solicitado, pero **no activa rastreo**; el formulario lo avisa. Para probar rastreo, crearlo con el usuario correcto asignado.
- RLS sigue activo en las nueve tablas de aplicación. No hubo migraciones, cambios de teléfono, workflows, Nginx, APK ni comandos GPS en esta entrega.

## Endpoints

| Método | Ruta | Respuesta / alcance |
| --- | --- | --- |
| GET | `/api/admin/devices/check-uniqueid?uniqueId=...` | `{exists}`; sesión y rol creador. Búsqueda global de unicidad. |
| POST | `/api/admin/devices` | `{device}`; sesión y rol creador, tenant/cuota/asignación validados. |
| GET | `/api/admin/devices` | `{items,total}`; Súper Admin global, Admin del tenant, Manager sólo dispositivos propios/usuarios gestionados. |
| GET | `/api/admin/devices/options` | Empresas, usuarios y grupos permitidos para el formulario, sin contraseñas ni claves. |
| GET | `/api/admin/tenant/quota` | Manager puede consultar cuota propia; sólo Súper Admin puede consultar otro `tenantId`. |
| DELETE | `/api/admin/devices/:id` | Endpoint previo conservado; Manager no adquiere permiso de eliminar. |

## Validación

- `npm run lint` y `npm run build`: verdes; UTF-8 sin BOM. Suite backend: **53 aprobadas, 0 fallos, 3 omitidas** cuando no se proporcionan DBs de prueba.
- Integración aparte con PostgreSQL real: **10/10**. Incluye Viewer 403, límites de Manager y tenant, validación de campos, duplicado/409, listado sin fugas, selección Super entre empresas, cuota concurrente, compensación y registro móvil. Se sembraron 50 dispositivos sólo en la DB aislada y el intento 51 devolvió `used:50,max:50`.
- Roles: **3/3**. APK no se recompiló ni modificó.
- Chrome local sobre el build final a **1440/375/414**: botón, formulario, creación simulada, duplicado inline, cuota 50/50, Manager/Viewer y prefijo Android; cero errores runtime. [Capturas y aclaraciones](screenshots/device-create/README.md), [resultados](screenshots/device-create/qa.json).
- Chrome público de producción a **1440/375/414**: login/servidor 200, assets sin fallos, cero errores runtime, sin sesión ni escrituras. [Resultados](screenshots/device-create/production-public-qa.json).
- Producción conserva **3 dispositivos**, igual al backup fresco de esta corrida; teléfonos coinciden con ese snapshot. Evolution principal `open`, Firebase montado y APK sigue 1.0.2 con su SHA anterior. No se enviaron mensajes ni se crearon vehículos de prueba en producción.

| Smoke producción, sin sesión | HTTP |
| --- | --- |
| `/` | 200 |
| `/api/server` | 200 |
| `/api/admin/devices` | 401 |
| `/api/admin/devices/check-uniqueid?uniqueId=12345678` | 401 |
| `/api/admin/devices/options` | 401 |
| `/api/billing/kpis` | 401 |
| `/api/app/version` | 200 |

La respuesta 200 del listado con sesión está verificada en la integración local por rol, **no se afirma comprobada con la sesión real de Miguel en producción**.

## Backup y rollback

- Privado local: `E:/VigilaTeh-backups/deploy-device-create-20261013-073341/`, ACL Miguel/SYSTEM. Dump PGDMP, lista `pg_restore`, archivos web/sidecar anteriores, logs, manifiestos, checksums y bundle final.
- Web anterior: `/opt/traccar/web.bak-20261013-073341`.
- Sidecar anterior: `/opt/vigilateh-whatsapp/crm-api.bak-20261013-073341`.
- Imagen anterior: `vigilateh-crm-pre-device-create:20261013-073341`.
- Se aplicó rsync con `--no-perms --no-owner --no-group`; owner conservado, directorios 755, archivos 644 y lectura por `traccar` verificada. **473 archivos web coinciden con el build por SHA-256**.
- Compose usa los tres archivos `docker-compose.yml`, `docker-compose.override.yml` y `docker-compose.android.yml`; sólo se recreó `crm-api`.

Rollback de **esta entrega** desde PowerShell, con el script del backup privado:

```powershell
& 'E:\VigilaTeh-backups\deploy-device-create-20261013-073341\ROLLBACK-DEVICE-CREATE.ps1'
```

Restaura imagen/archivos anteriores y web, conservando 755/644. No restaura DB, no desactiva RLS, no toca APK ni n8n. No usar el rollback integral de la entrega multi-tenant anterior para deshacer sólo esta función.

## Pendientes para Miguel

| Prioridad | Qué falta / motivo | Necesita | Acción exacta |
| --- | --- | --- | --- |
| P1 | Alta real y sesión autenticada de producción; se evitó crear vehículos ficticios | Cuenta Súper Admin/Admin y un IMEI controlado | Recargar producción → Ajustes → Dispositivos → Nuevo dispositivo → completar campos y asignación → Crear → confirmar tabla y `GET /api/admin/devices` 200 en Network. |
| P1 | Aislamiento real y acceso Manager, validado automáticamente con fixtures/DB aislada | Cuentas de otro tenant y Manager con usuarios gestionados | Iniciar con cada rol; comprobar que sólo aparecen usuarios/grupos autorizados. Viewer no debe tener el botón ni entrar a la vista. |
| P1 | Icono en mapa con ubicación real; un dispositivo recién creado todavía no tiene posiciones | GPS transmitiendo o celular asignado con consentimiento/permisos | Enviar su primera posición real → abrir mapa → confirmar tipo, color y tamaño. No se inventó una posición para forzar un marcador. |
| P2 | Cuota/duplicado visibles con cuentas reales, sin llenar producción con vehículos ficticios | Tenant de prueba con cuota llena y un IMEI ya existente | Intentar alta con cuota llena → mensaje dinámico; reutilizar IMEI → error inline. La prueba #51 ya pasó en DB aislada. |
| P2 | Verificación desde WebView en teléfono | APK v1.0.2 instalada | Cerrar/reabrir o recargar la APK → Ajustes → Dispositivos → comprobar el mismo formulario. No requiere otra APK. |

Commits: `831994cd` botón, `ab6c269c` modal, `e0612f11` backend, más documentación/evidencia de cierre. Sin git push. Demo y untracked originales conservados.
