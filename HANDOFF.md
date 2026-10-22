# HANDOFF — VigilaTeh

Actualizado: 2026-10-22. Repo: `C:\Users\Miguel\vigilateh-web\traccar-web`. Rama de trabajo actual: `feat/super-admin-multitenant`. No cambiar rama sin instrucción expresa.

## Producto y arquitectura
VigilaTeh es una plataforma GPS multi-tenant para una empresa que vende/instala rastreadores. El frontend se basa en Traccar Web 6.15.3; el sidecar Node/Express vive en `deploy/crm-api`, protege APIs y compone operaciones CRM. Nginx/BFF publica `https://vigilateh.duckdns.org` en Oracle Cloud. PostgreSQL almacena Traccar y tablas VigilaTeh con RLS. n8n ejecuta automatizaciones; Evolution API transporta WhatsApp.

- Navegador → Nginx/TLS → BFF del sidecar → Traccar HTTP local; endpoints propios consultan PostgreSQL con tenant/RLS.
- El BFF valida `JSESSIONID` y epoch; la autorización de tenant y rol se resuelve desde DB, nunca desde campos del request.
- Traccar escucha en loopback 8082 en Oracle. No reiniciar servicio ni aplicar cambios de producción sin solicitud/autorización específica.
- n8n y Evolution son servicios separados. Los workflows de producción no se editan desde despliegues ordinarios del frontend/sidecar.

## Ejecutar, probar y publicar
En el repo Windows usa PowerShell con rutas explícitas. `npm ci`, `npm run dev -- --host 127.0.0.1 --port 3001`; comprobaciones frontend: `npm run lint`, `npm run build`. Sidecar: `cd deploy/crm-api; npm ci; npm test`; integración tenant requiere PostgreSQL aislado y `RUN_TENANT_INTEGRATION=1`. No apuntar tests a DB productiva.

Para depurar una API local: levantar PostgreSQL/Traccar de desarrollo y CRM con `.env.local` privado; health `/api/crm/health`. Logs: filtrar `docker logs --tail 100 <crm-container>` por error. Docker puede no estar iniciado en Windows. No imprimir `.env`, bearer, cookies, teléfonos completos ni tokens.

Publicación Oracle es manual y requiere backup fresco verificado de DB, web y CRM, build probado, staging, permisos web (directorios 755, archivos 644), smoke y plan de rollback. Procedimientos/evidencia: [DEPLOY-ROLLBACK](docs/DEPLOY-ROLLBACK-20261010.md), [cierre de ajustes](docs/FINAL-ADJUSTMENTS-20261015.md), [validación](docs/final-adjustments-validation-20261015.json). Esta tarea no desplegó ni reinició servicios.

## Variables (nombres únicamente)
Frontend: `VITE_MAPILLARY_TOKEN`, `VITE_GOOGLE_MAPS_API_KEY`, `VITE_DEMO_MODE`. Sidecar: `DATABASE_URL`, `TRACCAR_URL`, `TRACCAR_SERVICE_TOKEN`, `SERVICE_ADMIN_EMAIL`, `SERVICE_ADMIN_PASSWORD`, `ALLOW_SESSION_ADMIN_ACTIONS`, `RUN_MIGRATIONS`, `MULTI_TENANT_ENABLED`, `NODE_ENV`, `PUBLIC_ORIGIN`, `TRUST_PROXY`, `DRY_RUN`, `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`, `FIREBASE_SERVICE_ACCOUNT`, `SMTP_HOST`, `SMTP_FROM`, `SMTP_USER`, `SMTP_PASS`, `TOMTOM_API_KEY`, `OSRM_URL`, `APP_VERSION_FILE`. No copiar valores al handoff.

## Dónde tocar qué
- Roles/rutas frontend: `src/common/auth/roles.js`, `src/Navigation.jsx`; backend guards: `deploy/crm-api/tenant.js`, `bff.js`, `manager-scope.js`.
- Tenants, membresías, límites y dispositivos: `tenant.js`, `tenant-routes.js`, `device-management.js`, migraciones `011+`, UI `src/super`, `src/settings/v2/DevicesPage.jsx`.
- Cobros, vencimientos y suspensión: `api.js`, `billing-reminders.js`, `service-billing.js`, `service-policy.js`, `service-job.js`, `src/billing`, `src/settings/v2/BillingSettings.jsx`.
- Georutas: `georoutes.js`, `georoute-*`, migración `020_georoute_geofences_copy.sql`, UI `src/settings/v2/GeoroutesPage.jsx`.
- Auditoría: `audit-writer.js`, `audit-http.js`, `audit-verify.js`, `src/super/AuditEvents.jsx`.
- Ayuda editable: `help-content.js`, `src/super/HelpEditor.jsx`, widget `src/help`; fallback `src/help/content.json`.
- Notificaciones por vehículo: `notification-preferences.js`, `tenant-whatsapp.js`, `src/notifications/NotificationsPage.jsx` y componentes.
- Comandos: `api.js`, `command-service.js`, `src/commands`.
- Cuentas espejo: `mirror.js`, `src/mirror`.
- Sesiones/login: `bff.js`, `sessionRevocation.js`, `src/login`; revocación por tabla epoch, no debilitarla.

## Timers y política funcional
Timers systemd del sidecar: `vigilateh-service-reminders.timer` (diario 08:00 America/Mexico_City), `vigilateh-service-suspend.timer` (00:00), `vigilateh-service-deliver.timer` (cada minuto). Hay timers de auditoría y georutas: revisar `deploy/audit/` y el host antes de tocar. Cron legado de billing reminders debe seguir inactivo. Política: aviso 3 días antes, 1 día de gracia, suspensión lógica automática sin detener reporte GPS; excluir Súper Admin, propietarios de tenant y service account 15; expiración NULL no suspende. Cambios de timers requieren dry-run y revisión de personas afectadas.

## Diagnóstico y cambios de esta tarea
1. Notificaciones por vehículo: `/api/notification-preferences` → `notification-preferences.js` consulta `/api/devices`. Deducción por código: el BFF convirtió 403/404 de validación Traccar en sesión inválida; además el observador global trataba cualquier 401 `/api/*` como logout. Ahora solo 401 de `/api/session` inicia flujo de sesión. La lectura Super Admin usa el token de servicio resuelto en servidor; el rol/tenant del cliente no participa. Archivos/líneas: `deploy/crm-api/bff.js:76,392` (solo 401 de sesión; preservar status upstream), `api.js:207,237` (mostrar status y solo 401 de sesión), `notification-preferences.js:44` (token servidor para Súper Admin), `src/common/util/sessionRevocation.js:13` (observar solo `/api/session`).
2. Dispositivos/Cobros: dispositivos llaman `/api/admin/devices` y `/api/super/devices`; cobros usan `/api/billing/*`. Los accesos administrativos a Traccar usan `TRACCAR_SERVICE_TOKEN`. `api.js` ahora distingue 401 de sesión de 401/403/404 de Traccar y devuelve HTTP en “Traccar request failed (HTTP N)”. No se reprodujo el banner: Docker Desktop local no estaba disponible y no se accedió a producción. Causa probable pendiente: token de servicio rechazado/expirado, URL o privilegio Traccar; verificar en entorno local autorizado `/api/session?token=…` sin imprimir token y revisar logs filtrados. El status HTTP ahora orienta el siguiente paso.
3. Pantallas hermanas: Clientes, Cobros, Auditoría, Georutas y Mi Empresa usan errores en pantalla en sus llamadas propias; el observador común era el vector de logout en 401 de datos. Solo `/api/session` ahora puede iniciar redirect. No se cambió rol, permiso ni cuota.

## Verificación de esta tarea
`node --test deploy/crm-api/bff.test.js deploy/crm-api/api.test.js`: suite relacionada pasa; test añadido cubre upstream 403/404/500 manteniendo sesión. `node --check` backend: OK; `node --test deploy/crm-api/bff.test.js deploy/crm-api/api.test.js`: 17/17 OK; ESLint dirigido a 5 archivos backend: OK; `npm run build`: OK. El lint global tardó más de 50 s y se interrumpió; encoding y ESLint dirigido sí pasaron. Smoke con sesión real no disponible: Docker Desktop no estaba iniciado; no se usaron datos productivos. El banner de Traccar queda documentado como causa probable no reproducida, no como fix confirmado.

## Pendientes y trampas
- Ejecutar tests de integración tenant con PostgreSQL aislado; en el entorno sin DB el runner omite esas pruebas.
- Confirmar con admin autorizado el status HTTP del request fallido y validar `TRACCAR_SERVICE_TOKEN`/`TRACCAR_URL` sin revelar secretos. No resetear token como primer paso.
- Confirmar en una sesión Super Admin que la cuenta lógica tiene `attributes.is_super_admin === true`; no inferir privilegio de `administrator` o `tenant_role` enviados por cliente.
- Traccar conserva flags/roles nativos además de `tc_tenant_members.role`; son capas distintas. RLS depende de `tenantAccess.run()`/contexto PostgreSQL; una query con pool raw puede saltárselo.
- BFF 401 de datos no significa sesión revocada; la revocación explícita usa `/api/session`/epoch y `session_revoked`. Mantener ambas semánticas separadas.
- `HANDOFF.md` es documento operativo local, puede quedar sin seguimiento; revisar `git status` antes de agregar archivos históricos.
- No hacer push. Evitar `git add -A`; commits selectivos. Nunca ejecutar tareas de producción si el alcance pide solo local.

## Referencias
[Roles y permisos](docs/roles-permisos.md) (si existe en esta rama); [rollback/deploy](docs/DEPLOY-ROLLBACK-20261010.md); [estado final R1–R5](docs/FINAL-ADJUSTMENTS-20261015.md); [API sidecar](deploy/crm-api/README.md) (si existe). Los enlaces marcados “si existe” deben verificarse antes de usarse como runbook.
