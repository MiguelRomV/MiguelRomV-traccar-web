# Mapa global, roles, geocercas, auditoría y Georutas — 2026-10-14

## Estado de entrega

Deploy técnico completado: web, sidecar y n8n publicados; migración 017 aplicada y smoke verde. Rama feat/super-admin-multitenant; commits locales por bloque, sin push. No se modifica la demo. El prompt enumera cinco bloques y menciona un sexto; se toma el sexto como despliegue/cierre.

| Bloque | Estado técnico | Validación pendiente |
| --- | --- | --- |
| 1 — Mapa Súper Admin | OK: todos los GPS, metadata, snapshot global cada 2 s, badge/modal y agrupación por empresa | Sesión real del Súper Admin con varias empresas |
| 2 — Roles | OK: docs/ROLES-AND-PERMISSIONS.md actualizado al código final | Decidir en otra fase si corregir inconsistencias documentadas |
| 3 — Geocercas | OK técnico desplegado: configuración por dispositivo y sentido, maestros nativos, permisos, compensación y n8n publicado | Cruce real entrada/salida y recepción en Android/WhatsApp |
| 4 — Alertas de auditoría | PARCIAL: cuatro reglas implementadas, auditadas y simuladas localmente; cuatro mensajes de prueba aceptados por Evolution | Confirmar recepción de esos cuatro mensajes en …3478; no se reenvían |
| 5 — Georutas | OK técnico desplegado: modelo, API, wizard, edición y estados/alertas simulados | Recorrido y entrega real con hardware |
| 6 — Deploy | OK: backups, 017, sidecar, web, n8n y timers; guardas/smoke aprobados | Validación autenticada y hardware |

## Implementación

### Mapa global y permisos

El BFF autoriza el WebSocket global solo tras resolver el rol real en DB; consulta cada 2 s, refresca el store para quitar GPS eliminados, y cierra la conexión si se retira el rol. Admin/Manager/Viewer conservan permisos nativos. La metadata incluye empresa, owner y clientes asignados Manager/Viewer; la fecha de alta usa atributos confiables o device.create auditado y muestra “No registrada” para GPS legado sin evidencia. El botón Ir a Empresa filtra la vista por tenant.

La matriz de roles distingue UI, backend y Traccar nativo. Documenta administrator visual frente a is_super_admin real, flags de Viewer, comandos Manager legado y límites adicionales nativos; no se elevan permisos para ocultar inconsistencias.

### Geocercas

GET/POST `/api/geofences/:id/notify-config`, restringidos a Súper Admin/Admin. Solo admite vehículos de la empresa resuelta; geocercas legadas compartidas entre empresas ambiguas devuelven conflicto. La edición respeta readonly/can_geofence y permisos nativos.

Dos maestros geofenceEnter/Exit con managedBy, tenant_id, geofenceId, **geofenceIds** y array devices; notificators web,firebase. La propiedad geofenceIds se verificó en NotificationManager de Traccar 6.15.3 instalado. Vínculos usuario/dispositivo/notificación y geocerca se gestionan vía API nativa. Un fallo de permisos compensa la fase nativa y conserva la configuración anterior. Ambos sentidos apagados quedan guardados, no reactivan avisos generales por accidente.

n8n filtra por geocerca, usuario, dispositivo y sentido. El push del sidecar aplica el mismo criterio. Se preservan las notificaciones generales ajenas a esta configuración. WhatsApp principal se usa solo si el tenant no tiene instancia propia configurada; una instancia propia configurada pero caída no deriva mensajes a otra cuenta. Sin cambiar cron de cobro: continúa inactivo/no publicado.

### Alertas de auditoría

Implementadas en audit-verify.js / audit-alerts.js. device.move, user.delete, tenant.create y audit.chain.broken generan alerta sin esperar al digest. La firma estable de roturas evita una nueva alerta por el propio registro del incidente. Se mantiene alias audit.integrity.failed legado.

Pruebas ficticias en DB local: cuatro eventos y cuatro alertas auditadas, sin mover/eliminar/crear entidades en producción. El transporte de producción aceptó una sola prueba de cada tipo a la cuenta Súper Admin habilitada, teléfono …3478. Esto prueba aceptación del proveedor, no lectura/recepción final en el teléfono. Evidencia segura: audit-alerts-validation-20261014.json. Diagnóstico fresco: Evolution 200/open; el close del reporte anterior es histórico. SMTP y Nova siguen sin configuración.

### Georutas: modelo / backend / wizard / edición / alertas

- **Modelo:** migración 017, cinco tablas (rutas, asignaciones, eventos, runs y delivery), propietario traccar, RLS ENABLE+FORCE, claves compuestas de empresa y validaciones. Baja lógica conserva historial.
- **Backend:** CRUD, preview, asignaciones, recálculo optimista por revisión e historial de siete días paginado. Guards de rol y empresa, dispositivos bloqueados contra traslados concurrentes y escritura auditada en la misma transacción.
- **Ruta:** OSRM HTTPS real, timeout 12 s y error claro ante fallo; no inventa una línea recta como sustitución. Cinco controles al 20/40/60/80/100 % de distancia acumulada, radio 150 m. Se regeneran controles automáticos al recalcular; API admite controles personalizados válidos.
- **Wizard:** cinco pasos: empresa/nombre/origen/destino, recorrido, duración/tolerancia/radio, días/horario, dispositivos de la empresa. Bottom sheet y footer visible en 375/414 px.
- **Edición:** línea verde, círculos numerados, añadir por clic, arrastrar y eliminar waypoint con recálculo; origen/destino arrastrables en wizard. Los cambios que fallan restauran la vista previa anterior.
- **Estado:** un viaje esperado por ventana diaria, horario America/Mexico_City con medianoche; sin horario usa ventana diaria completa. Inicio cerca del origen, llegada tras salir, controles visitados/omitidos, tarde, timeout y resumed interno.
- **GPS:** acepta posiciones válidas, recientes (5 min), nuevas y dentro de la ventana; datos viejos se indican como desactualizados. No se fingen movimientos de GPS de producción.
- **Job:** timer cada minuto, exclusión mutua por advisory lock; estado/evento/auditoría/outbox transaccionales. Desvío como máximo cada 10 min por ruta/dispositivo, incluso al salir/entrar de nuevo. Started/checkpoint_hit/resumed quedan internos; desvío/control omitido/llegada/tarde/timeout encolan WhatsApp/push según preferencias y elegibilidad.
- **Entrega:** persistencia por canal, hasta 12 intentos separados 10 min; máximo diez trabajos y presupuesto 45 s por corrida. Verifica empresa/ruta/dispositivo activos antes de entregar. No garantiza recepción ni exactamente una entrega frente a fallos parciales de proveedores. Push exige credencial y tokens válidos; la APK actual se conserva.

El geocoder TomTom existente respondió 403 en la prueba pública. La búsqueda de Georutas usa fallback Photon con debounce 800 ms, abort/caché y atribución OpenStreetMap; coordenadas manuales siguen disponibles. OSRM respondió 200/Ok/LineString y Photon 200. Ambos servicios públicos dependen de disponibilidad y cobertura; no se extendió el autocomplete de Nominatim.

## Endpoints nuevos

| Método | Ruta | Uso |
| --- | --- | --- |
| GET/POST | /api/geofences/:id/notify-config | Leer/guardar sentidos por vehículo |
| GET/POST | /api/georoutes | Listar/crear |
| POST | /api/georoutes/preview | OSRM sin persistencia |
| GET/PATCH/DELETE | /api/georoutes/:id | Detalle/editar/desactivar |
| POST | /api/georoutes/:id/devices | Reemplazar asignaciones |
| POST | /api/georoutes/:id/recalculate | Ajustar waypoints y geometría |
| GET | /api/georoutes/:id/events | Últimos siete días con limit/offset |

## Evidencia local

Lint y build verdes; UTF-8 sin BOM, 446 archivos / 0 errores. Backend: 60 aprobadas, 15 omitidas que corresponden a suites de integración sin DSN; integración ejecutada por separado: 23 aprobadas / 0 omitidas / 0 fallos. Cubre aislamiento/roles, permisos nativos y compensación, auditoría fallida sin persistencia, simulación GPS y delivery simulado.

Chrome/Playwright 1440×1000, 375×667 y 414×896: wizard guardado, búsqueda, mapa/controles, edición real de waypoints, agrupación/badge, geocercas, sin errores de runtime ni scroll horizontal. **Datos locales ficticios**, no sesión de producción. Capturas y JSON: screenshots/georoutes-20261014/. La comprobación pública tras deploy se documenta aparte.

## Despliegue y rollback

Backup fresco: `E:/VigilaTeh-backups/deploy-georoutes-20261014-185322`. PGDMP, pg_restore --list, hashes SHA-256 local/remoto, web/sidecar, imagen previa, bundle Git y unidades systemd. n8n tiene export de workflow y backup SQLite privados propios.

Rollback web: `/opt/traccar/web.bak-20261014-185322`; sidecar: `/opt/vigilateh-whatsapp/crm-api.bak-20261014-185322`; imagen: `vigilateh-crm-pre-georoutes:20261014-185322`. La migración aditiva 017 no se borra en rollback de aplicación; no se restaura toda la DB ni se pierden posiciones nuevas.

**Resultado:** 017 registrada, cinco tablas nuevas owner traccar y RLS forzado; 17 tablas de aplicación protegidas en total. Conservados 3 GPS (IDs 1/262/263), membresías, teléfonos, tokens push y Firebase. APK intacta 1.0.3/code3, SHA-256 45924594c3269fe270f144c17976421d649275057ff58b99034eb536365a18a2.

478 archivos web idénticos al build por SHA-256, permisos 755/644 y READABLE_OK; 52 archivos runtime del contenedor idénticos al código/migraciones locales. Solo crm-api recreado con los tres Compose. Nginx, Traccar nativo, Evolution, otros contenedores y demo conservados.

n8n published_verified, credenciales y workflows ajenos conservados, cron de cobros inactivo. Timers audit-verify, audit-alerts y georoutes activos. Primera ejecución automática Georutas: exit 0 / Result=success a las 2026-10-15 00:58:03 UTC (2026-10-14 18:58:03 México). Producción tiene **0 georutas de prueba**: simulación GPS, CRUD y delivery se hicieron en DB local.

Snapshot global interno de producción: 3 dispositivos y 3 posiciones, todos con metadata de empresa y owner. Cadena: 86 eventos / 0 roturas. Evolution 200/open. Email/Nova sin configurar, no bloquean el canal WhatsApp.

Smoke real: web/server/health 200; devices, super/devices, super/users, super/audit, super/audit/options, billing/kpis, georoutes y notify-config sin sesión 401; app/version y APK 200. POST move-tenant sin sesión 401, sin ejecutar traslado.

Chrome de producción 1440/375/414: login visible, sin errores de runtime, assets fallidos, scroll horizontal ni escrituras. No se usó una sesión autenticada en esta prueba pública. JSON seguro completo: georoutes-deploy-validation-20261014.json.

Rollback preparado y validado sintácticamente: `ROLLBACK-GEOROUTES.ps1` dentro del backup fresco; restaura web/sidecar/imagen/unidades y workflow previo, preservando la migración aditiva y posiciones nuevas. **No se ejecutó rollback**: ninguna guarda de publicación falló.

Commits locales: 8da6d411 (mapa), d1490108 (roles), 62476b5a (geocercas), 52c8224d (alertas), 4ef8fa78 (metadata/accesibilidad del mapa), b6f0a5e5 (Georutas); cierre documental en el commit posterior. No se hizo push. Los untracked históricos del operador permanecen fuera de estos commits.

## Pendientes para Miguel

| Prioridad | Qué / motivo | Acción exacta |
| --- | --- | --- |
| P1 | Recepción real de las cuatro alertas, sin confirmación humana | Revisar WhatsApp receptor …3478; confirmar device.move, user.delete, tenant.create y cadena rota. No repetir las pruebas |
| P1 | Cruce real de geocerca y push Android no simulables con hardware local | Ajustes → Geocercas → editar → Notificaciones: elegir MOTO DT150 y entrada/salida; guardar y realizar un cruce seguro. Confirmar recepción y ausencia de avisos apagados |
| P1 | Recorrido real / cobertura OSRM / push de Georutas | Ajustes → Georutas → Nueva georuta: origen/destino reales, horario y MOTO DT150; guardar y recorrer de forma segura. Revisar estados, controles y alertas |
| P2 | Validación autenticada multiempresa | Login Súper Admin → Mapa; comprobar empresas/grupos, badge y acceso Ir a Empresa. Manager/Viewer deben mantener alcance propio |
| P2 | TomTom 403; fallback Photon público | Si se desea volver a TomTom, habilitar Search API y revisar restricciones de la key configurada; después reconstruir/publicar. Puede seguir usando Photon o coordenadas |
| P2 | Email/Nova opcionales sin credenciales | Configurar SMTP_HOST/SMTP_FROM y servicio SMTP en env privado; NOVA_WEBHOOK_URL si se desea canal adicional. No bloquea WhatsApp |
| P2 | Roles inconsistentes heredados | Revisar decisiones de la sección Inconsistencias detectadas en ROLES-AND-PERMISSIONS.md; corregir en una fase específica |

No se han enviado comandos de corte/restablecimiento, movido GPS, cambiado teléfonos ni activado el cron de cobros en estas pruebas.
