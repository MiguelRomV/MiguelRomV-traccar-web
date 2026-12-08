## Cierre final — 2026-10-15
- R1 OK: exclusiones de Súper Admin, propietarios, servicio 15 y vencimientos NULL; dry-run: 0 recordatorios / 0 suspendibles.
- Tres timers activos. Próximos MX: suspensión 16/10 00:00; recordatorios 16/10 08:00; entrega cada minuto.
- R2 OK: ayuda revalida al abrir, ETag/304 y no-cache; pendientes y categorías vacías ocultos.
- R3 OK: KPIs/filtros consistentes, fechas MX inclusivas, exportación y paginación conservan filtros.
- R4 OK: búsqueda, geocercas, copia inactiva sin vehículos, permisos/RLS y layout sin encimados.
- R5 OK: ajuste global de modales; comprobado a 1440/375 px.
- Smoke: web/server/ayuda 200; billing/devices/tenants/copy sin sesión 401. PID Traccar intacto.
- Lint/build verdes; 78 unitarias y 33 integraciones pasan; 1 prueba unitaria omitida por entorno.
- Backup: E:/VigilaTeh-backups/deploy-final-20261015-174003/ (DB/web/CRM, SHA-256 y bundle verificados).
- Pendiente Miguel: validar Auditoría, Georutas, Ayuda y modales con su sesión; completar las 34 respuestas.
- Pendiente: confirmar el primer recordatorio real cuando corresponda. No se enviaron pruebas.
- Detalle: [FINAL-ADJUSTMENTS-20261015.md](docs/FINAL-ADJUSTMENTS-20261015.md).

# Deploy diseño + recordatorios + ayuda — reintento OK (2026-10-15)

**Web, sidecar y nuevo workflow publicados. Timers nuevos instalados y apagados.** Sin push, sin APK y sin mensajes/pushes/comandos de prueba.

Causa del 404 resuelta: faltaba `webhookId` en el nodo nuevo; n8n registraba una ruta prefijada. Se corrigió solo ese workflow. POST vacío sin firma desde crm-api ahora devuelve **401**. Workflow GPS, versión activa y credenciales conservados; no se probó el webhook GPS.

018/019 reconocidas como instaladas: **no reaplicadas**. RLS forzado en 22 tablas. `firebaseFile:true`. Web: 476 archivos por hash, owner/permisos 755/644 correctos. Smoke **200 / 200 / 200 / 401** para web/server/help/billing; devices y super/tenants 401. Traccar activo con mismo PID, GPS/membresías/teléfonos/tokens preservados. No se observaron posiciones nuevas en la ventana.

| Bloque | Producción |
| --- | --- |
| B1 — Logs | Evidencia anterior conservada; sin envíos nuevos. |
| B2 — Auditoría | Publicado; revisión de Miguel pendiente. |
| B3 — Georutas | Publicado; revisión de Miguel pendiente. |
| B4 — Manager | Publicado; sesión real pendiente. |
| B5 — Recordatorios/suspensión | Código publicado. Timers `disabled/inactive`; no automatización diaria activa. |
| B6 — Ayuda editable | Publicado, 34 preguntas y endpoint público 200; contenido editable por Super. |

Dry-run de 2026-10-15 México: **0 recordatorios / 0 suspendibles / 0 escrituras / 0 mensajes / 0 pushes**. Romero (16): sin vencimiento configurado, ningún recordatorio. Ana Morales (17): vence 2026-11-14, ningún recordatorio hoy. Timers OFF hasta decisión de Miguel.

Lint/build y tres pruebas focalizadas verdes. Auditoría: 178 eventos, cero roturas. Fix local `e7481ac1`.

Backup fresco: `E:/VigilaTeh-backups/deploy-design-retry-20261015-135005/`. Rollback disponible; no fue necesario. [Reporte P1–P7](docs/DESIGN-RETRY-20261015.md) · [Evidencia](docs/design-retry-validation-20261015.json).

**Pendientes:** validar Auditoría/Georutas/Manager/Ayuda con sesión real; decidir timers; confirmar recordatorios reales en el próximo evento sin simular; definir vencimiento de Romero si corresponde y editar respuestas/contactos de ayuda.

Las secciones siguientes son históricas; el rollback del intento previo ya fue superado por este deploy.

---

# Diseño, recordatorios y ayuda — cierre de corrida (2026-10-15)

**Seis commits locales completos; despliegue revertido por guarda n8n 404. Producción sana.** No se reintentó.

| Bloque | Resultado |
| --- | --- |
| B1 — Logs 24 h | OK; WhatsApp 08:53 confirmado por Miguel. |
| B2 — Auditoría | OK local, referencias incorporadas; versión anterior en producción. |
| B3 — Georutas | OK local, referencias incorporadas; versión anterior en producción. |
| B4 — Manager | OK local: cuatro tabs y cinco campos con validación estricta. |
| B5 — Recordatorios/suspensión | OK local; 018 aplicada, runtime/jobs no activos tras rollback. |
| B6 — Ayuda editable | OK local; 019/34 preguntas en DB, runtime/web no publicados. |
| Deploy | FALLO de guarda: nuevo webhook firmado devolvió 404. Rollback OK. |

Lint/build verdes; 72 pruebas backend aprobadas (una omitida por entorno), 30 de integración aprobadas. Chrome QA 1440/375/414. Migraciones 018/019 aplicadas juntas y retenidas como esquema aditivo; vencimiento nativo restaurado para compatibilidad con runtime anterior. Sin nuevos mensajes ni comandos GPS.

Smoke tras rollback: web 200, server 200, billing/devices/WhatsApp 401. Web anterior verificado por hash (478 archivos), imagen anterior del sidecar, Traccar mismo PID, workflows/credenciales previos conservados. Nuevo workflow inactivo; tres timers nuevos no instalados. Preservados GPS, membresías, teléfonos y tokens push. No se observaron posiciones nuevas en la ventana, por lo que no se afirma una transmisión real nueva.

**Pendiente P1:** diagnosticar registro/ruta del nuevo webhook n8n y autorizar otro intento con backup fresco; el preflight debe reconocer 018/019 ya instaladas. Validación autenticada productiva y entrega real de recordatorios pendientes. Se conservan las 34 preguntas, incluidas respuestas pendientes de edición.

Reporte completo, commits, comparativas y acciones: [DESIGN-REMINDERS-HELP-20261015.md](docs/DESIGN-REMINDERS-HELP-20261015.md). [Evidencia del rollback](docs/design-deploy-validation-20261015.json).

Backup privado: `E:/VigilaTeh-backups/deploy-design-20261015-132902/`. Sin push. Las secciones siguientes son históricas; la recepción del WhatsApp 08:53 ya está confirmada.

---

# Revisión de notificaciones — B1 (2026-10-15)

125 ejecuciones de notificaciones y 96 de otro workflow exitosas en 24 h; ninguna ejecución fallida. Tres jobs con salida 0 y timers activos. Los dos supuestos timeouts de n8n son avisos de configuración futura. Evolution registra tres errores de conexión/protocolo (stream 503/515 incluidos), recuperados; no equivalen a respuestas HTTP fallidas. Sin incidencia de entrega activa confirmada; Miguel confirma WhatsApp desde 08:53. Se reportan los eventos históricos sin bloquear ni reenviar pruebas. Evidencia: docs/design-notifications-24h-20261015.json.

---

# Actualización — siete fixes y permisos Manager (2026-10-15)

**Web, sidecar y workflow publicados; smoke verde. Siete commits locales separados, sin push.**

| Bloque | Estado |
| --- | --- |
| 1 — 403 Súper Admin | OK técnico: alcance universal verificado en DB y credencial de servicio. |
| 2 — Auditoría | OK técnico: diseño compacto, colores, inspección y fechas ISO. |
| 3 — Georutas | OK técnico: tabs, lista/detalle/mapa/historial y móvil. |
| 4 — Editar vehículo | OK técnico: campos completos, IMEI inmutable y auditoría. |
| 5 — Mensajes auditoría | OK técnico: mensajes explicativos con emoji/severidad/actor/empresa/fecha. |
| 6 — Notificaciones | PARCIAL: guardado de ocho alertas corregido; WhatsApp aceptó una simulación. Recepción humana y push pendientes. |
| 7 — Manager | OK técnico: asignados y rutas propias, geocercas/avisos/reportes/espejo/rápidos; operaciones administrativas bloqueadas. |

Lint/build verdes, 68 pruebas backend y 26 de integración aprobadas. QA Chrome con fixtures 1440/375/414, comparativas antes/después y login público productivo sin errores. Las pantallas autenticadas productivas requieren validación de Miguel; no se afirman verificadas con su sesión. Preservados tres GPS, membresías, teléfonos, tokens push, APK 1.0.3 y 17 tablas RLS. Evolution open, timers activos, 478 archivos web y 58 runtime por hash; auditoría 119 eventos / cero roturas. Sin migración nueva, sin cambios en demo ni Nginx.

Una sola ignición simulada, ejecución 5471 a las 08:53:05 México, WhatsApp aceptado al usuario 16 / …3478. Push=0: tiene token válido, pero no suscripción ignitionOn/firebase. Usuario 1 conserva teléfono y WhatsApp OFF; no se reactivó. No se enviaron comandos GPS ni se repitieron pruebas.

**Pendientes:** confirmar ese WhatsApp; con la cuenta usuaria habilitar los avisos deseados en Notificaciones por Vehículo y validar push en el próximo evento; revisar los siete bloques con sesiones reales Súper Admin/Manager. Cron diario de Cobro permanece inactivo.

Backup y rollback: `E:/VigilaTeh-backups/deploy-seven-fixes-20261015-084735/ROLLBACK-SEVEN-FIXES.ps1`. Reporte: [SEVEN-FIXES-20261015.md](docs/SEVEN-FIXES-20261015.md). Evidencia: [seven-fixes-deploy-validation-20261015.json](docs/seven-fixes-deploy-validation-20261015.json). Capturas y comparativas: [README](docs/screenshots/seven-fixes-20261015/README.md).

---

# Actualización — Mapa global, geocercas y Georutas (2026-10-14)

**Deploy técnico completado. Migración 017 aplicada, web/sidecar/n8n publicados y smoke verde. Sin push.**

| Bloque | Estado |
| --- | --- |
| 1 — Mapa global | OK: snapshot en vivo de todos los tenants, grupos y badge con detalle. |
| 2 — Roles/permisos | OK: [ROLES-AND-PERMISSIONS.md](docs/ROLES-AND-PERMISSIONS.md), actualizado al código final. |
| 3 — Geocercas | OK técnico: entrada/salida por vehículo, permisos nativos, n8n y push filtrados. Cruce real pendiente. |
| 4 — Auditoría WhatsApp | PARCIAL: cuatro reglas y pruebas locales OK; cuatro mensajes aceptados por Evolution. Falta confirmar recepción en …3478. |
| 5 — Georutas | OK técnico: modelo/backend/wizard/waypoints/estados/alertas simulados; recorrido real pendiente. |
| 6 — Deploy/cierre | OK: backup fresco, 017, RLS, timers, integridad y smoke. |

Lint/build verdes; 60 pruebas backend y 23 de integración aprobadas, sin fallos. Chrome 1440/375/414 con fixtures locales verifica wizard/mapa/geocercas; login público de producción también sin errores. Preservados 3 GPS, membresías, teléfonos, tokens push, Firebase y APK 1.0.3. 478 archivos web y 52 runtime verificados por hash, 17 tablas con RLS forzado, primera corrida del job OK; auditoría 86 eventos / 0 roturas.

WhatsApp principal **open** en esta revisión (close de secciones anteriores es histórico). Cron de cobro inactivo. TomTom Search devolvió 403; Georutas funciona con fallback Photon o coordenadas. OSRM real 200. No se generaron movimientos/GPS/rutas ficticias en producción.

Backups y rollback: `E:/VigilaTeh-backups/deploy-georoutes-20261014-185322/ROLLBACK-GEOROUTES.ps1`. Reporte completo, endpoints, limitaciones y acciones P1/P2: [GEOROUTES-20261014.md](docs/GEOROUTES-20261014.md). Evidencia: [georoutes-deploy-validation-20261014.json](docs/georoutes-deploy-validation-20261014.json).

**Pendientes de Miguel:** confirmar cuatro alertas en WhatsApp; probar cruce de geocerca y recorrido de georuta/push Android; verificar vista Súper Admin con sesión real. No reenviar pruebas ni cambiar teléfonos por suposición.

---

# Actualización — Cinco mejoras y Auditoría v2 (2026-10-14)

**Deploy técnico completado. Web/sidecar publicados, migración 016 aplicada, smoke verde y cadena 10 eventos / 0 roturas.** Sin push.

| Bloque | Estado |
| --- | --- |
| 1 — Dispositivos Globales | OK técnico: todos los tenants, filtros, metadata y Mover. |
| 2 — Usuarios Globales | OK técnico: listado global y baja lógica protegida. |
| 3 — Auditoría | PARCIAL: modelo/hash/catálogo/UI/export OK; jobs activos, entrega de alertas pendiente. |
| 4 — Diseño Geocercas | OK técnico: seis paneles, comparativas 1440/375/414. |
| 5 — GPS | PARCIAL: catálogo instalado completo; falta validar OCI y hardware. |

Lint/build verdes; 51 pruebas backend y 19 de integración aprobadas. Conservados 3 GPS, membresías, teléfonos, push/Firebase y APK 1.0.3. WhatsApp principal sigue close; SMTP y Nova no configurados. Validación autenticada con Miguel pendiente; el QA visual local usa fixtures y la comprobación pública real cubre login/asset/runtime.

Backup fresco y rollback: `E:/VigilaTeh-backups/deploy-audit-global-20261014-162920`. Detalle por subbloque, endpoints, evidencia, commits y acciones de pendientes: [AUDIT-GLOBAL-20261014.md](docs/AUDIT-GLOBAL-20261014.md). Catálogo: [GPS-SUPPORTED-DEVICES.md](docs/GPS-SUPPORTED-DEVICES.md).

---

# Actualización — Reorganización maestra y APK 1.0.3 (2026-10-14)

**Deploy técnico completado. Web, sidecar y APK 1.0.3 publicados; smoke 200/200/401/200/200.**

E: y SSH desbloqueados. Migraciones 014 y 015 aplicadas: 0 dispositivos móviles eliminados, conteo final cero. Conservados 3 GPS físicos, todos los teléfonos y tokens FCM previos. Once tablas RLS y Firebase montado. WhatsApp principal responde, pero su instancia está close: pendiente P1; no se reinició ni modificó Evolution.

Publicados: traslado sin origen, Ajustes por rol, usuarios/dispositivos globales, cobros por empresa, auditoría y retirada de tracking móvil. APK versionCode 3 / 1.0.3, firma compatible, solo WebView + FCM.

Lint/build verdes antes de publicar; hashes web/APK y permisos 755/644/legibilidad verificados. Backup fresco y rollback: `E:/VigilaTeh-backups/deploy-master-settings-20261014-001005`. Sin push, sin tocar demo, sin mensajes/comandos ni traslados reales de prueba.

Pendientes: P1 reconectar WhatsApp principal; P2 validación autenticada de Miguel e instalación de APK/prueba push en teléfono. Endpoints, commits, rutas, evidencia y acciones: [MASTER-SETTINGS-20261013.md](docs/MASTER-SETTINGS-20261013.md).

---

# Actualización — Panel Súper Admin y UX móvil (2026-10-13)

**Deploy técnico completado. Web y sidecar publicados, migración 013 aplicada y smoke verde.**

Mejora 1 PARCIAL: estados web publicados; el aviso nativo definitivo requiere futura APK. Mejoras 2 y 3 publicadas: menú reorganizado, usuarios consolidados, movimientos con cuotas/permisos/rollback y auditoría RLS. Lint/build verdes, 13 pruebas PostgreSQL, 53 backend, 9 Android y Chrome 1440/375/414. Conservados los 3 dispositivos, todos los teléfonos, Evolution open, Firebase y APK 1.0.2. No push ni movimientos de prueba reales.

Backup y rollback: `E:/VigilaTeh-backups/deploy-super-panel-20261013-114901`. Pendiente validación autenticada con Miguel y futura APK para el cambio nativo.

Reporte, capturas, commits, endpoints y rollback: [SUPER-PANEL-20261013.md](docs/SUPER-PANEL-20261013.md).

---

# Actualización — creación de dispositivos (2026-10-13)

Web y sidecar publicados: botón y formulario Nuevo dispositivo, roles Súper Admin/Admin/Manager, cuota y unicidad protegidas en backend. APK sin cambios; hereda el frontend. Lint/build y smoke verdes. Validación real con Miguel pendiente.

Reporte por fases, capturas, endpoints, backups, rollback y pendientes: [DEVICE-CREATION-20261013.md](docs/DEVICE-CREATION-20261013.md).

---

# VigilaTeh — entrega multi-tenant y APK v1.0.2

Fecha: 2026-10-13, America/Mexico_City. Rama web: `feat/super-admin-multitenant`. Rama Android: `feat/v1.0.2`.

**Deploy técnico completado.** Web, backend, migraciones, workflow de WhatsApp y APK publicados. Smoke final verde. La validación de cuentas reales y de entrega en un teléfono queda pendiente para Miguel; no se presenta como realizada.

## Estado por fase

| Fase | Estado | Resultado |
| --- | --- | --- |
| 0 — Preparación | OK | Rama, auditoría, backups DB/web/sidecar/repositorio; restauración aislada y RLS comprobados. |
| 1 — Fixes 1–4 | OK | Implementados, probados y publicados; detalle abajo. |
| 2 — DB/modelo | OK | 011 y 012 aplicadas y registradas en `schema_migrations`; nueve tablas con RLS forzado. |
| 3 — Backend | OK | Súper Admin, empresas, cuotas concurrentes, suspensión, permisos nativos y aislamiento. |
| 4 — WhatsApp por empresa | OK | Instancia/clave independiente por tenant; n8n publicado; principal conectado. Vincular números nuevos y probar recepción real queda pendiente. |
| 5 — Frontend | OK | Panel Clientes (Empresas), roles, empresa/cuotas/WhatsApp y cambio obligatorio de contraseña. |
| 6 — APK | OK | Release firmado 1.0.2 en Escritorio y producción, hash público verificado. Prueba física pendiente. |
| 7 — Deploy | OK | Backend, web, APK y workflow publicados; permisos, hashes y smoke correctos. Nginx sin cambios. |
| 8 — Reporte | OK | Evidencias, rollback y pendientes documentados aquí. |

## Fixes 1–4

1. **Street View:** cerrado por defecto, apertura desde el botón del mapa, persistencia `localStorage.streetViewPanelOpen`. Sin consultas mientras permanece cerrado; Mapillary sigue con intervalo de 30 s.
2. **Eliminar vehículo:** papelera para administración, confirmación escrita `ELIMINAR`, endpoint protegido y notificación de baja móvil. El Admin de empresa tiene esta capacidad aunque su usuario nativo sea `administrator=false`.
3. **Cuenta:** retirada la tarjeta «Rastreo de este dispositivo» y sus imports.
4. **Registro móvil manual:** Android ID de 16 caracteres, `/mobile-device`, copiar/compartir, registro por Admin, estado consultable y polling de cinco minutos. Login por sí solo no crea un dispositivo ni inicia rastreo sin asignación, consentimiento y permisos. Push registrado/eliminado considera usuario y Android ID; la baja detiene el servicio.

## Multi-tenant y permisos

- Miguel, usuario 1, conserva su cuenta y es Súper Admin. Tenant principal: 4 miembros y 4 vehículos; cuota inicial 50 usuarios/50 vehículos. La cuenta de servicio 15 conserva su función interna y no recibe membresía ni acceso al panel.
- Nuevos owners son usuarios Traccar **no administradores**, con grupo raíz propio y subusuarios administrados. El conteo incluye al owner y excluye usuarios eliminados lógicamente.
- Cuotas bloqueadas transaccionalmente; fallos de permisos compensan la creación nativa. No se permiten cambios de flags privilegiados, atributos de tenant ni permisos entre empresas desde un Admin.
- BFF valida el estado de usuario/tenant en cada autorización; suspender bloquea sesiones actuales. Reanudar conserva los usuarios que ya estaban deshabilitados antes.
- Cobro, recordatorios, historial, espejos, push y auditoría se aíslan mediante contexto y RLS. La ausencia de contexto deniega datos. Los owners no entran como clientes facturables sujetos a suspensión automática.
- SMTP no configurado: invitación manual autorizada, contraseña temporal aleatoria de 12 caracteres mostrada una vez, copiar, WhatsApp y `mailto`. Registro de método/fecha sin contraseña. Primer acceso obliga a cambiarla; si se configura SMTP, queda preparado el envío automático.
- WhatsApp principal conserva instancia y claves existentes. n8n resuelve tenant/destinatario desde relaciones del servidor; no acepta una redirección arbitraria por teléfono/tenant del payload. Cron diario de Cobro sigue **inactivo**.

## Endpoints

| Área | Rutas principales |
| --- | --- |
| Súper Admin | `GET /api/super/dashboard`; `GET/POST /api/super/tenants`; `GET/PATCH/DELETE /api/super/tenants/:id`; `POST .../:id/suspend`, `POST .../:id/resume` |
| Admin empresa | `GET/PATCH /api/admin/tenant/me`; `GET /api/admin/tenant/quota`; alias `/api/admin/tenant/users` y `/:id` |
| WhatsApp empresa | `GET /api/admin/tenant/whatsapp/status`, `GET .../qr`; `POST .../connect`, `.../disconnect`, `.../test` |
| Notificaciones internas | `POST /api/internal/tenant-whatsapp`, bearer interno y relaciones/preferencias verificadas |
| Móvil | `POST /api/admin/register-mobile-device`; `GET /api/app/device-status?androidId=...`; `DELETE /api/admin/mobile-device/:userId` |
| Vehículos / contraseña | `DELETE /api/admin/devices/:id`; `POST /api/account/password` |

`POST /api/app/register-device` ya no registra automáticamente. Los endpoints móviles de push/version/configuración conservan sus guardas correspondientes.

## Evidencia y límites

- `npm run lint` y `npm run build`: verdes. Revisión adicional de archivos de pruebas y `git diff --check` al cierre.
- Backend: **53 pruebas aprobadas, 0 fallos, 2 omitidas** por requerir DB. La integración nueva se ejecutó aparte con PostgreSQL real: **9/9**, incluyendo RLS incluso para el dueño de tablas, aislamiento HTTP, concurrencia, compensación, suspensión y onboarding. La prueba legacy de recordatorios con su DB específica no se ejecutó; la nueva cobertura por tenant sí pasó.
- Roles/workflow: **5/5**. Android: **6 pruebas**, lint y `clean assembleRelease` verdes. Imagen Docker local arrancó y respondió health 200.
- Chrome sobre build local: **1440, 375, 414 y 768 px**, APIs de negocio interceptadas con fixtures. Alta, invitación, contraseña, roles, cuotas, suspensión, QR, registro móvil y Street View sin errores runtime ni scroll horizontal de página. [Evidencia y límites](docs/screenshots/multitenant/README.md), [resultados](docs/screenshots/multitenant/qa.json).
- Chrome público de producción: login visible, assets correctos, cero errores runtime a **1440/375/414**, sin sesión ni credenciales ni escrituras. [Resultados](docs/screenshots/multitenant/production-public-qa.json). Las capturas `production-*.png` son del login real; las demás son fixtures, no empresas reales.
- Producción: cuatro dispositivos visibles por API nativa, todos con tenant y grupo raíz; Evolution principal HTTP 200, estado `open`; Firebase montado como archivo válido. No se enviaron comandos, WhatsApp ni push de prueba durante esta entrega.

| Smoke final | HTTP |
| --- | --- |
| `/` | 200 |
| `/api/server` | 200 |
| `/api/billing/kpis` sin sesión | 401 |
| `/api/app/version` | 200 |
| `/apk/vigilateh-latest.apk` | 200 |
| `/api/devices`, `/api/admin/whatsapp/status`, `/api/super/tenants`, `/api/admin/tenant/me` sin sesión | 401 |

## APK y actualización

- Escritorio: `C:/Users/Miguel/Desktop/vigilateh-v1.0.2.apk`, **3,358,562 bytes**.
- Producción: `/opt/vigilateh-apk/vigilateh-v1.0.2.apk`; symlink `vigilateh-latest.apk` actualizado.
- [Descargar APK](https://vigilateh.duckdns.org/apk/vigilateh-latest.apk).
- `versionCode=2`, `versionName=1.0.2`, conforme al prompt.
- SHA-256: `1f4b938adf11fbf474745aecc3b18e37ba6c092f96d211c4e60774d08576a199`.
- Certificado igual al de 1.0.1: `aa3c55659137965d0865745eeca0010ccf08d960c03ed19b62e794ba35c15ed8`.
- **Instalar 1.0.2 manualmente la primera vez:** 1.0.1 ya tenía versionCode 2 y su actualizador sólo compara ese número. Se respetó el code solicitado. El actualizador nuevo contempla versión semántica/hash para este caso; la firma permite reemplazar la instalación existente.

## Backups, despliegue y rollback

Backup privado principal: `E:/VigilaTeh-backups/deploy-multitenant-20261012-233855/`. Acceso local limitado a Miguel/SYSTEM. Incluye dump inicial, `pre-011.dump` y `pre-012.dump`, listas `pg_restore`, SHA-256, web/sidecar frescos, bundles, manifiestos de archivos y respaldo n8n. No publicar estos respaldos: contienen datos/configuración privados.

- Web anterior: `/opt/traccar/web.bak-20261013-005056`.
- Sidecar anterior: `/opt/vigilateh-whatsapp/crm-api.bak-20261013-005056`.
- Imagen anterior: `vigilateh-crm-pre-mega:20261013-005056`.
- Staging: `/tmp/vigilateh-mega-20261013-005056`.
- n8n: `/tmp/vigilateh-tenant-wa-20261013-010604-57246b01`, export/SQLite y SHA-256 copiados al backup local; workflow `ejplnFosQayoi0O3` publicado y activo. Credenciales y workflows ajenos preservados.
- Web aplicado mediante `rsync --no-perms --no-owner --no-group`, owner del destino conservado, directorios 755 y archivos 644. `READABLE_BY_TRACCAR=OK`, `PERMS_OK` y **473 archivos coincidentes por SHA-256**.

Comando de Compose correcto para futuras recreaciones (también para rollback):

```bash
cd /opt/vigilateh-whatsapp
sudo docker compose -f docker-compose.yml -f docker-compose.override.yml -f docker-compose.android.yml up -d --no-deps crm-api
```

Incidencia corregida: la primera recreación omitió `docker-compose.android.yml` y perdió los mounts/variables de Firebase y app-version. Se detectó `firebaseFile:false`, se recreó con los tres archivos y se verificó `firebaseFile:true` y metadata pública 1.0.2. No se declara recepción push durante ese intervalo ni recuperación de mensajes no entregados. El servicio anterior se restableció mientras transferían los dumps para reducir la indisponibilidad de API.

Para revertir sólo web: `sudo rsync -a --delete --no-perms --no-owner --no-group /opt/traccar/web.bak-20261013-005056/ /opt/traccar/web/`, restaurar owner del backup, normalizar 755/644 y repetir smoke. No borrar el backup.

Rollback integral disponible en `ROLLBACK-MEGA.ps1` dentro del backup privado: restaura primero workflow previo, luego web/APK y backend. **Antes de arrancar backend viejo hay que desactivar RLS**, pues ese código no establece contexto. Se conservan los datos y columnas aditivas; no se restaura el dump entero automáticamente para no perder telemetría reciente. Si se redepliega después de ese rollback, volver a aplicar 012 explícitamente para reactivar políticas. Dumps completos disponibles como último recurso.

## Pendientes para Miguel

No hay P0 identificado. Ninguna fase ejecutable quedó omitida por agotar tres intentos. Los siguientes pasos necesitan un teléfono, una cuenta real o decisiones externas:

| Prioridad | Qué falta / por qué | Necesita Miguel | Acción exacta para desbloquear |
| --- | --- | --- | --- |
| P1 | Validación real Súper Admin/Admin; sólo se crearon tenants de fixtures en local | Sesión de Miguel y cuenta de prueba independiente | En producción: Clientes (Empresas) → Nuevo Cliente → 50/50 → copiar credenciales una vez → iniciar como Admin → cambiar contraseña → confirmar que no aparece Clientes y Cobro sólo muestra su empresa; probar suspensión/reactivación del tenant de prueba. |
| P1 | Validación física APK, alta/baja y entrega push; las pruebas automatizadas no demuestran recepción | Android y permisos/consentimiento del usuario | Instalar APK 1.0.2 manualmente → login sin asignación → Mi dispositivo móvil → copiar ID → Admin registra ID → conceder permisos/consentimiento → confirmar ubicación → eliminar registro desde Admin → confirmar que el rastreo se detiene; push inmediato o polling de hasta 5 min. |
| P1 | WhatsApp de un nuevo tenant y recordatorio real; emparejamiento requiere escanear QR | Número propio del Admin de prueba y teléfono receptor controlado | Admin de prueba → Ajustes → Cuenta → Mi WhatsApp → Conectar → escanear QR → Enviar prueba; confirmar origen del número de esa empresa. Verificar principal por separado sin desconectarlo. |
| P1 | Rotación de claves previamente expuestas, solicitada en el prompt; no se puede inferir cuáles ni cambiar integraciones por suposición | Inventario de claves y ventanas de rotación | Inventariar credenciales expuestas; regenerar en el proveedor y actualizar secretos privados del sidecar/n8n simultáneamente; recrear sólo servicios afectados y repetir smoke. No pegar claves en chat ni guardarlas en Git. |
| P1 | Revisión legal del consentimiento antes de distribuir rastreo a clientes | Aprobación del aviso y del consentimiento por quien corresponda | Revisar `ConsentManager.kt`, `MainActivity.kt` y aviso de privacidad publicado; aprobar finalidad, revocación y tratamiento antes de distribución comercial. |
| P2 | SMTP opcional; entrega por email automático no configurada | Servicio SMTP si se desea activar; invitación manual ya funciona | Configurar SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD/SMTP_FROM en el archivo privado del sidecar y recrear `crm-api` con los tres archivos Compose. Luego crear un tenant de prueba y verificar email. |
| P2 | Ficha expandida del vehículo tapa controles inferiores en móvil; no se rediseñó el mapa | Decisión de diseño para otro ajuste | Hoy: contraer la ficha con su flecha antes de abrir Street View. Futuro: ajustar ficha/controles y repetir QA a 375/414 px. |
| P2 | Dependencias del sidecar: `npm audit --omit=dev` conserva 3 hallazgos high en http-proxy-middleware/micromatch/braces, existentes antes de esta entrega | Fase de parches con validación BFF | En `deploy/crm-api`: revisar `npm audit --omit=dev`; evaluar retirar la dependencia si no se usa o actualizarla; correr suite BFF, build de imagen y smoke. No aplicar `npm audit fix --force` a ciegas (propone un downgrade mayor). Evidencia privada: `mega-sidecar-audit.json`. |

El cron diario permanece desactivado por la decisión vigente. El MRR del panel se estima desde las suscripciones registradas; no se inventó un precio de licencia empresarial ausente del modelo.

## Commits y alcance conservado

Web: `cd5a900d`, `56741619`, `7494e740`, `c0d8ecb1`, `4780eb0f`, `2cfc48fe`, `123520a3`, `319f47c8`, `78dc6daf`; más el commit documental de cierre. Android: `ad83227`, `a537a04`, `85843ac`.

Sin push. Demo sin cambios. No se cambiaron teléfonos, no se recreó Evolution ni los contenedores openintel. Los 13 untracked originales y las capturas preexistentes se conservaron sin agregar a Git. Working tree: **puerta omitida por autorización explícita del operador**, nunca «working tree limpio». Sólo se agregaron los archivos de esta entrega. Espacio E: aproximadamente 229 GB al cierre de build.
