# VigilaTeh — handoff general del proyecto

**Actualizado:** 22 de octubre de 2026 (America/Mexico_City)

**Repositorio:** traccar-web (web, sidecar API y fuentes de automatización)

**Rama:** feat/super-admin-multitenant

**HEAD conocido:** 09d04426 — Docs: actualizar handoff de diagnóstico

**Producción:** https://vigilateh.duckdns.org

Este documento permite retomar VigilaTeh sin el historial del chat. No contiene secretos. “Estado actual” refleja verificaciones recientes; los documentos enlazados registran entregas históricas y pueden haber sido superados.

## 1. Producto

VigilaTeh es la plataforma GPS de una empresa mexicana que vende e instala rastreadores. Se basa en Traccar Web/Server 6.15.3 y agrega gestión multiempresa, usuarios, vehículos, cobros, geocercas, notificaciones, ayuda y auditoría.

Los rastreadores físicos reportan directamente a Traccar. La web consulta telemetría, eventos, rutas y geocercas con el alcance autorizado. El sidecar administra las funciones propias. PostgreSQL comparte host/esquema con Traccar; las tablas de aplicación usan Row Level Security (RLS). Nginx publica HTTPS. n8n, Evolution API y Firebase ofrecen automatización, WhatsApp y push.

Este checkout contiene la web y deploy/crm-api, migraciones, unidades systemd, workflows fuente y documentos. El APK Android se mantiene fuera del package web; comprobar el repo/build Android antes de declarar versión.

## 2. Estado actual de producción

Verificado el 22 de octubre de 2026:

- Smoke: / 200, /api/server 200, /api/help/content 200, /api/billing/kpis sin sesión 401 esperado. /api/devices y /api/super/tenants sin sesión 401 esperado.
- Web estática en /opt/traccar/web. Owner observado opc:opc, directorios 755, archivos 644; index legible por Traccar.
- Sidecar vigilateh-whatsapp-crm-api-1 activo. Su contenedor se recreó para cargar el token actualizado que ya estaba en Compose; GET de solo lectura a Traccar respondió 200. El token no se imprimió.
- La corrección de horarios se publicó tras autorización de Miguel y luego se amplió al encontrar timestamps UTC sin zona horaria. `formatter.js` ahora agrega `Z` solo a strings datetime sin sufijo de zona y siempre formatea en America/Mexico_City; valores ISO con offset se conservan. `DeviceRow.jsx` usa ese formateador para lastUpdate. ESLint focalizado, build, fixture de conversión y smoke pasan. PostgreSQL confirmó que `tc_devices.lastupdate` y `tc_positions.fixTime/deviceTime/serverTime` son `timestamp without time zone` con valores UTC; Traccar REST devuelve offset `+00:00`. Antes de la corrección, la cadena naive se interpretaba como hora local. Último bundle desplegado: `assets/index-Dqfdw4fO.js`, SHA-256 `b269618daab0d29c522854b96660df00d14b9d815a12672ed6bebe9a3ca2339c`, coincide con build local. Smoke más reciente: / 200, /api/server 200, /api/help/content 200, /api/billing/kpis anónimo 401.
- src/main/DeviceRow.jsx y src/common/util/formatter.js contienen la corrección desplegada pero siguen sin commit ni push. HANDOFF.md es un cambio local. Los documentos históricos/capturas sin seguimiento de docs deben quedarse fuera de cualquier commit no solicitado.
- La publicación horaria solo reemplazó archivos web estáticos. No reinició Traccar y no cambió DB, n8n o Evolution. No se enviaron comandos GPS ni mensajes de prueba.

### Respaldos recientes (solo Oracle)

- /var/backups/vigilateh-crm-bugfix-20261022-114537/: traccar.dump, 47,680,303 bytes y pg_restore --list válido; crm-api, 73 archivos/622,381 bytes; web.tar.gz, 6,019,225 bytes y lista tar válida.
- /var/backups/vigilateh-timezone-20261022-195113/web.tar.gz: backup anterior a corrección, 6,429,872 bytes, modo 600, tar válido; su directorio privado está en modo 700.
- /var/backups/vigilateh-timezone-utcfix-20261022-2231/web-before.tar.gz: respaldo previo a la normalización UTC-naive, 6,835,986 bytes, modo 600, tar válido; carpeta modo 700.
- Staging: /var/tmp/vigilateh-timezone-20261022-195113/stage/build/. Aplicados 57 archivos distintos; se verificaron 476 por hash, cero faltantes, mismatch o eliminaciones.
- Segundo staging: /var/tmp/vigilateh-timezone-utcfix-20261022-2231/stage/; bundle instalado y hash verificado. Actualización estática aditiva; no se reinició ningún servicio.

Los respaldos pueden contener datos sensibles: conservar en Oracle, no adjuntar ni copiar fuera sin autorización. No restaurar DB completa para revertir un cambio web/sidecar porque se perderían posiciones nuevas.

### Telemetría y horario (muestra puntual)

A las 01:11 UTC del 23/10, MOTO DT150 (deviceId 263) tenía 60 posiciones en la hora anterior; última posición válida 01:07:44Z, velocidad 0 km/h y hueco máximo observado 903 s. Sí reportaba; velocidad cero significaba detenido. Dispositivo 1 tenía 63 posiciones, última 01:11:59Z y hueco máximo 710 s. No asumir que esas cifras siguen vigentes.

En capturas de Super Admin y Manager, Windows marcaba 22:20 del 22/10 y la UI 04:20 del 23/10. La causa confirmada es que las consultas SQL devuelven timestamps UTC `without time zone`; PostgreSQL JSON los serializa sin `Z`, mientras el navegador los interpretaba como hora local. El formateador común normaliza esos strings como UTC antes de mostrar la zona Mexico City; ISO con `+00:00` queda intacto. Fixture de ambos formatos: `2026-10-23 04:20:37` y `2026-10-23T04:20:37.000+00:00` → `2026-10-22 22:20:37`. Corrección desplegada en `index-Dqfdw4fO.js`. Falta validación visual de Miguel tras volver a recargar; hacerlo en Super Admin y Manager. Si persiste, capturar hora local y timestamps raw de la respuesta; no ajustar la hora de los GPS ni del servidor. 0 km/h no implica desconexión.

## 3. Arquitectura

    Navegador (React/Vite; estáticos /opt/traccar/web)
         │ HTTPS
         ▼
    Nginx (TLS y proxy)
       ├── Traccar Server 6.15.3 (API GPS/WebSocket, puerto interno 8082)
       └── CRM sidecar (Express/BFF/APIs, puerto interno 8090)
             ├── PostgreSQL compartido; RLS en tablas de aplicación
             ├── Evolution API (WhatsApp)
             ├── Firebase Cloud Messaging (push)
             └── n8n (workflows/webhooks)

El dispositivo GPS habla directamente con Traccar; no atraviesa navegador, sidecar ni n8n. tc_positions conserva timestamps UTC. La web consulta REST/WebSocket por proxy. El token administrativo de Traccar vive solo en entorno servidor. deploy/crm-api/server.js configura Express/PostgreSQL, runtimeConfig, módulos y BFF. Migraciones solo corren con RUN_MIGRATIONS=true. No asumir que compose local replica Oracle.

## 4. Desarrollo local

### Web

- npm ci en raíz.
- npm run start -- --host 127.0.0.1 --port 3001.
- npm run lint ejecuta encoding y ESLint global; puede tardar por SVGs. Para pocos archivos: ./node_modules/.bin/eslint --max-warnings 0 <rutas> (PowerShell: eslint.cmd).
- npm run build genera build/; prebuild sincroniza contenido de ayuda.
- Build actual pasó. Sigue existiendo aviso de que DevicesPage se importa estática y dinámicamente; no impide build.

### Sidecar

- Directorio deploy/crm-api. Instalar npm ci, iniciar npm start o node server.js según package.json; puerto 8090, health /api/crm/health.
- Suite focalizada: node --test bff.test.js api.test.js; completa: node --test *.test.js.
- Integración puede requerir TEST_TENANT_DATABASE_URL, TEST_TENANT_ADMIN_URL o REMINDERS_TEST_DB_URL y solo debe usar DBs aisladas.
- Mantener RUN_MIGRATIONS apagado salvo cambio de esquema aprobado y respaldado. Nunca apuntar tests a DB productiva.

### Higiene

Existen .env y .env.local privados en este workspace: no abrirlos, mostrarlos, copiarlos ni agregarlos a Git. Usar .example para consultar nombres. Mantener build, node_modules, dumps, APK, capturas y documentos sin seguimiento fuera de commits salvo petición expresa. Este workspace es PowerShell; Linux corre dentro de SSH. Verificar el shell para no mezclar sintaxis/rutas.
## 5. Configuración (nombres, nunca valores)

No todas estas variables se definen en cada entorno.

- Sidecar/runtime: DATABASE_URL, TRACCAR_URL, TRACCAR_SERVICE_TOKEN, SERVICE_ADMIN_EMAIL, SERVICE_ADMIN_PASSWORD, PORT, ENV_FILE, PUBLIC_ORIGIN, TRUST_PROXY, NODE_ENV, RUN_MIGRATIONS, MULTI_TENANT_ENABLED, ALLOW_SESSION_ADMIN_ACTIONS, DRY_RUN, EVOLUTION_URL, EVOLUTION_API_KEY, EVOLUTION_INSTANCE, FIREBASE_SERVICE_ACCOUNT, SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, SMTP_FROM, OSRM_URL, TOMTOM_API_KEY, APP_VERSION_FILE, SERVICE_NOTIFICATIONS_URL.
- Vite: VITE_APP_VERSION, VITE_SUPPORT_URL, VITE_WEBHOOK_WHATSAPP, VITE_MAPILLARY_TOKEN, VITE_GOOGLE_MAPS_API_KEY, VITE_TOMTOM_API_KEY, VITE_PHOTON_URL.
- Pruebas: TEST_TENANT_DATABASE_URL, TEST_TENANT_ADMIN_URL, REMINDERS_TEST_DB_URL.

Todo VITE_* queda en el bundle de navegador. Nunca almacenar ahí contraseñas, credencial de servicio, Firebase privado, Evolution API key u otro secreto administrativo. Restringir las claves públicas por API/origen/cuota. No mostrar variables con TOKEN, KEY, PASSWORD, SECRET, cookies o URLs DB.

## 6. Identidad y permisos

El backend es la autoridad. tenant.js resuelve identidad/membresía de sesión y DB. Solo attributes.is_super_admin === true persistido concede alcance global. role, tenantId, administrator o flags enviados desde el cliente nunca conceden privilegios. tenantAccess.run() fija contexto de empresa dentro de transacción para RLS.

- Súper Admin: alcance global a tenants, usuarios, cuotas, dispositivos, auditoría, licencias/cobro entre empresas y ayuda.
- Admin: gestiona su empresa, clientes/usuarios, dispositivos y cobros propios dentro de cuota.
- Manager: usuario operativo con más permiso que Viewer, limitado a dispositivos asignados/accesibles, geocercas autorizadas y georutas propias; edición whitelisted solamente.
- Viewer: permisos Traccar nativos y asignaciones.
- Son capas distintas: tc_tenant_members.role, attributes.is_super_admin, tc_users.administrator, flags nativas readonly/disableReports/limitCommands/allowExport/can_geofence y relaciones usuario-dispositivo/grupo.
- Manager no gestiona tenant/cuotas, usuarios globales, IMEI, movimientos, borrado ni comandos avanzados. Ocultar un menú no sustituye un guard backend.

Ver [ROLES-AND-PERMISSIONS.md](docs/ROLES-AND-PERMISSIONS.md) antes de alterar acceso. No cambiar permisos para resolver errores de UI.

## 7. Mapa funcional de código

| Función | UI principal | Backend/consideraciones |
|---|---|---|
| Login, sesión, revocación | src/login, App.jsx, Navigation.jsx | bff.js, api.js, sessionRevocation.js, migración 007. Solo sesión inválida/revocada cierra sesión. |
| Mapa y unidades | src/main, src/map, src/store | API/WebSocket Traccar, BFF y map-tenancy.js. WebSocket global solo Super Admin real. |
| Iconos y capas | src/resources/icons/vehicles, VehicleIcon3D, src/map/overlay | vehicleType/vehicleColor/vehicleSize; Mapillary en StreetViewMini. |
| Replay/reportes | src/other/ReplayPage.jsx, src/reports | API Traccar; conservar distinción fixTime/deviceTime/serverTime. |
| Notificación por vehículo | src/notifications, src/main | notification-preferences.js, notify.js, geofence-notify.js, tenant-whatsapp.js; preferencias por vehículo, tenant y canal. |
| Tenants | src/settings/v2 | tenant-routes.js, tenant.js, super-management.js, master-admin.js; cuota, tenant, owner y traslados. |
| Usuarios | settings/v2/UsersPage.jsx y src/super | accounts.js, super-management.js; alta/rol/contraseña/membresía/baja lógica. |
| Dispositivos | settings/v2/DevicesPage.jsx | device-management.js, manager-device-editor.js, device-scope.js; unicidad, cuota, asignación y campos limitados. |
| Cobro/suspensión | src/billing, settings/v2/BillingSettings.jsx | api.js, billing-reminders.js, service-billing.js, service-job.js; migrations 003/009/015/018. Es gestión comercial, no pasarela/CFDI. |
| Geocercas | src/other/GeofencesPage.jsx y settings | geofence-notify.js, manager-geofences.js más API nativa; compartidas requieren scope estricto. |
| Georutas | settings/v2/GeoroutesPage.jsx | georoutes.js, georoute-job.js/state.js, migración 017 y timer; OSRM + Photon. |
| Auditoría | src/super/AuditEvents.jsx | audit-routes.js, audit-writer.js, audit-verify.js, audit-alerts.js; hash chain, alcance y exportación auditada. |
| Centro de ayuda | src/help, settings Super | help-content.js, migración 019, /api/help/content; contenido editable en DB. |
| Cuenta/Mi Empresa | settings/v2/AccountPage.jsx, CompanyPage.jsx | tenant-routes.js, accounts.js; datos y cuotas permitidas. |
| WhatsApp tenant | Ajustes Super / Mi Empresa | tenant-whatsapp.js, notify.js, Evolution. Credenciales solo server-side; caída de instancia no debe enviar a otro tenant. |
| Comandos | src/commands y Command* | api.js, command-service.js; comandos reales pueden afectar GPS/vehículo. No usar como pruebas. |
| Espejo | src/mirror | mirror.js, migración 008; token bearer con vencimiento/revocación. |
| Video | src/video | /api/video/* de api.js; puede requerir servicio externo. |
| Navegación | src/Navigation.jsx, SideNav/BottomMenu | UI no reemplaza guards de backend. |

El tracking móvil fue retirado en migración 014 y entrega Android; FCM/push se conservó. Este package no acredita build del APK.

## 8. Esquema y RLS

Tablas nativas tc_* contienen usuarios, dispositivos, grupos, geocercas, eventos y posiciones; las tablas propias también usan tc_*. No tratar el esquema Traccar como CRUD libre ni borrar posiciones para arreglar pantallas.

Fuente de migraciones: deploy/crm-api/migrations/001–020. Hitos: 007 sesión/revocación; 008 espejo; 009 recordatorios de clientes; 010 push; 011–012 multi-tenant/backfill; 013/016 auditoría; 014 eliminación tracking móvil; 015 billing empresa; 017 georutas; 018 vencimiento/recordatorios; 019 ayuda; 020 copiar geocercas. Evidencia del cierre 15/10 indica 018–020 ya aplicadas en producción. No re-ejecutar SQL manualmente; comprobar schema_migrations con autorización.

Tablas de aplicación seleccionadas usan RLS ENABLE y FORCE con app.tenant_id/app.is_super_admin. No afirmar que las tablas nativas de Traccar tienen RLS. La migración 018 preserva vencimiento comercial en attributes.serviceExpirationTime y evita expiración nativa para habilitar periodo de gracia. Cambiarlo afecta login/suspensión.

Usar transacciones, tenantAccess.run(), auditoría y compensación en acciones que cambien Traccar + DB. Rollback dirigido; restauración completa DB puede borrar telemetría nueva.

## 9. Cobro, política y timers

Política acordada: aviso tres días antes, un día de gracia, suspensión lógica después, sin detener GPS. Excluir Super Admin/owner/cuenta interna conforme a policy; vencimiento NULL no suspende. No usar disabled nativo ni parar ingestión para suspensión.

service-job.js procesa reminders/suspend/deliver; service-policy.js calcula calendario; service-billing.js crea outbox; billing-reminders.js cubre recordatorios a clientes y es otro flujo.

Timers observados active en Oracle el 22/10:

| Unidad | Horario | Función |
|---|---|---|
| vigilateh-service-reminders.timer | Diario 08:00 America/Mexico_City | Recordatorios de servicio |
| vigilateh-service-suspend.timer | Diario 00:00 America/Mexico_City | Expiración/gracia |
| vigilateh-service-deliver.timer | Cada minuto | Entrega outbox |
| vigilateh-georoutes.timer | Cada minuto | Estado y eventos de georutas |
| vigilateh-audit-verify.timer | Diario 03:00 America/Mexico_City | Integridad/auditoría |
| vigilateh-audit-alerts.timer | Cada cinco minutos | Alertas pendientes |

Confirmados con systemctl is-active/list-timers. No ejecutar jobs manualmente ni alterar timers sin aprobación y dry-run. El workflow legacy de billing reminders aparece históricamente inactivo/despublicado; comprobar estado actual de n8n antes de tocarlo.

## 10. Integraciones

- Traccar REST/WebSocket vive en red privada, puerto 8082. TRACCAR_SERVICE_TOKEN solo servidor. Cambiar Compose no cambia el environment del contenedor iniciado; recrear únicamente CRM bajo autorización y verificar con GET de lectura, sin mostrar credencial.
- Nginx termina TLS y dirige web/API. Archivo histórico /etc/nginx/conf.d/vigilateh-gps.conf; snippets /etc/nginx/snippets/vigilateh/. Para cambiarlo: backup, nginx -t y luego reload. El fix horario no lo tocó.
- PostgreSQL database traccar. Backup de referencia: sudo -u postgres pg_dump -Fc traccar; validar tamaño y pg_restore --list. No exponer credenciales ni usar chmod 777.
- Evolution API transporta WhatsApp. HTTP accepted no prueba recepción humana.
- Workflows fuente n8n están en deploy/n8n. Webhook esperado usa /webhook/ (no /webhook-test/), path y método idénticos. POST vacío sin firma 401/403 sugiere que la ruta está registrada; 404 sugiere ruta inexistente. No tocar workflow GPS al reparar otro.
- Firebase push requiere FIREBASE_SERVICE_ACCOUNT y token móvil vigente; push se conserva pese al retiro del tracking móvil.
- OSRM/Photon cubren rutas/búsquedas. Nominatim solo búsqueda explícita conforme política. TomTom devolvió 403 históricamente y Photon hizo fallback.
- Mapillary se llama desde web y su token se incorpora al bundle si se configura; restringir por API/origen/cuota. Google Street View se deshabilitó por billing.

## 11. Despliegue y rollback

Seguir [DEPLOY-ROLLBACK-20261010.md](docs/DEPLOY-ROLLBACK-20261010.md) y los cierres por feature. Producción solo con autorización expresa y alcance claro.

1. Verificar branch, HEAD, status y diff; separar archivos tracked y untracked.
2. Ejecutar lint/tests/build apropiados.
3. Respaldar cada componente que se tocará. Dump DB privado con pg_restore --list; tar de web/CRM, tamaño/hash/permisos.
4. Crear staging nuevo bajo /var/tmp desde artefactos revisados. No subir docs, capturas, .env, dumps o APK fuera del alcance.
5. Web: solo build. Owner observado opc:opc; dirs 755, files 644; index legible. No propagar ACLs Windows. Instalar assets hashados primero e index/service worker al final. En fixes mínimos, usar despliegue aditivo y revisar hashes/missing/mismatch/deletions.
6. Sidecar: nombrar servicio crm-api y --no-deps; instalar solo archivos autorizados. Revisar health y logs filtrados, sin secretos.
7. Smoke anónimo: web/server/help 200; billing/devices/super-tenants 401 esperado. No prueba flujo autenticado.
8. Si falla, restaurar solo componente modificado desde backup de la corrida; permisos y smoke. No restaurar DB completa por falla web.
9. No commit/push salvo instrucción/alcance. Si build publicado no corresponde a commit, documentarlo.

## 12. Riesgos y trampas

- Un 401/403/404 de datos no significa sesión cerrada. Fix f498f171 conserva status upstream; solo la sesión inválida/revocada debe terminar login.
- Token actualizado en Compose no cambia environment del contenedor vivo. Nunca imprimir Authorization, bearer o JSESSIONID.
- Traccar timestamps son UTC. dayjs/toLocaleString local puede mostrar diferencias; reutilizar zona explícita America/Mexico_City.
- “No reporta” requiere revisar frecuencia, fixTime/serverTime, validez, cobertura, alimentación y configuración. Velocidad cero significa detenido.
- administrator legacy no equivale a is_super_admin. Solo atributo persistido real eleva.
- No desactivar RLS para corregir una query; usar tenantAccess.run().
- Migraciones 018/019/020 constan aplicadas; no repetir por intuición.
- HTTP 200/accepted no prueba entrega WhatsApp/push.
- Service worker puede retener bundle viejo; forzar reload y verificar worker/assets.
- Mutaciones autenticadas requieren Origin público y sesión correcta. Origin erróneo genera falso 403.
- No ejecutar docker compose up general: puede recrear Traccar/DB/n8n/Evolution. Usar servicio explícito y --no-deps.
- PowerShell no acepta sintaxis Bash ni rutas /c/...; verificar shell.
## 13. Pendientes

### P1 — Validación visual de hora
Recargar Chrome desktop y Android y comparar el mismo GPS en sesiones Super/Admin/Manager. Debe coincidir en America/Mexico_City y cambiar de fecha cerca de medianoche. Falta validación post-publicación.

### P1 — Telemetría con gaps
Observar 30–60 min: fixTime/serverTime, validez, frecuencia y gaps. Revisar batería, antena, cobertura, modo ahorro/ignición y configuración con instalador. ServerTime actualizado y fixTime atrasado apunta a GPS; ambos atrasados apunta a transmisión/energía/cobertura. No enviar comandos de motor.

### P1 — Sesiones reales
Validar Notificaciones por Vehículo, Auditoría, Georutas y Ayuda con Super/Admin/Manager. Confirmar entrega solo en el próximo evento normal; no simular ni cambiar teléfonos por suposición.

### P2 — Ayuda/proveedores
Revisar las 34 preguntas existentes y editar respuestas/contactos sin resembrar sobre DB. Verificar Firebase, SMTP y TomTom con estado sanitizado.
### P2 — Sincronizar Git
El fix de horas ya está publicado, pero sus fuentes siguen uncommitted/unpushed. Revisar diff y correr lint/build; seguir instrucción de Miguel para commit/push. No agregar documentos/capturas untracked. Los históricos de docs se dejaron intactos.

## 14. Referencias

- [Roles y permisos](docs/ROLES-AND-PERMISSIONS.md)
- [Georutas, mapa, geocercas y auditoría](docs/GEOROUTES-20261014.md)
- [Cierre 15/10](docs/FINAL-ADJUSTMENTS-20261015.md)
- [Bitácora deploy/rollback](docs/DEPLOY-ROLLBACK-20261010.md)
- [Sidecar CRM API](deploy/crm-api/README.md)
- [Workflows n8n](deploy/n8n/README.md) y [recordatorios](deploy/n8n/BILLING-REMINDERS.md)
- [Creación de dispositivos](docs/DEVICE-CREATION-20261013.md), [Panel Súper Admin](docs/SUPER-PANEL-20261013.md), [Ayuda](docs/DESIGN-REMINDERS-HELP-20261015.md), [Iconos](docs/ICONOS-AUDIT-20261012.md), [Mapillary](docs/MAPILLARY-20261012.md)

## 15. Al retomar

1. Leer HANDOFF.md; revisar git status --short, git branch --show-current y git log -5 --oneline.
2. Separar cambios tracked de documentos sin seguimiento; no usar git add -A ni git add ..
3. Identificar endpoint, caller, status y guard antes de atribuir una causa.
4. Para GPS registrar UTC/hora México, fixTime/serverTime, validez, velocidad y edad.
5. Para producción exigir autorización, backup fresco, staging verificado, hashes, smoke, límites y rollback. No imprimir secretos.
