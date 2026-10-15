# Reintento diseño + recordatorios + ayuda — 2026-10-15

**Deploy completado. Timers nuevos instalados, desactivados e inactivos.** Sin push, sin APK, sin mensajes/pushes/comandos de prueba.

## P1 — Causa raíz comprobada

Contenedor real: `n8n`. Workflow nuevo: `vigilatehServiceNotifications`, «VigilaTeh — avisos de servicio». Método `POST`, path configurado `vigilateh-service-notifications`.

El nodo del JSON y del workflow importado no tenía `webhookId`. La tabla `webhook_entity` registró:

`vigilatehServiceNotifications/service%20webhook/vigilateh-service-notifications`

El sidecar utiliza `http://127.0.0.1:5678/webhook/vigilateh-service-notifications`, método POST. No utiliza `/webhook-test/`; no había diferencia de método ni prefijo global. `WEBHOOK_URL` solo señala el base local.

La función instalada `n8n-workflow/dist/cjs/node-helpers.js:935–949`, `getNodeWebhookPath`, añade workflowId/nombre del nodo cuando `node.webhookId` es undefined. Esto explica el 404 incluso después de aparecer «Activated workflow» en el log. No era un fallo de permisos ni de Origin.

En P1 el workflow estaba inactivo por el rollback anterior. `list:workflow --active=true` mostró solo los workflows GPS y expiración WhatsApp. El tail del log conserva tanto su activación previa como «POST vigilateh-service-notifications is not registered». POST vacío **sin firma**, desde crm-api a la ruta nueva: 404. No se llamó al webhook GPS ni a rutas existentes.

## P2 — Fix y registro

Commit `e7481ac1`: solo se añade `webhookId: "vigilateh-service-notifications"` al nodo nuevo. Se conserva la URL corta del sidecar, estable y ya correcta. No se modifica ningún workflow existente.

Después del backup se importó/publicó únicamente el nuevo workflow, en el proyecto propietario. Se reinició solo `n8n`, con polling readiness de máximo 90 s. Inventario de los otros workflows y hash de credenciales iguales al backup.

Registro final: método POST / path `vigilateh-service-notifications`. La única comprobación posterior fue POST vacío **sin firma** desde crm-api: **401**. La rama de rechazo no invoca el envío. No se ejecutó una prueba firmada ni un mensaje real.

GPS: workflow `ejplnFosQayoi0O3` conserva versión activa `0be36537-f6d5-4865-be7c-08a696da9f5b`, nodos, conexiones, estado activo y registro POST `traccar`. Última ejecución exitosa observada: 5517 a 2026-10-15 16:55:36.800 UTC. Es una ejecución real anterior; no se simuló otra ni se afirma un evento nuevo durante esta ventana. El cron legacy `vigilatehBillingReminders` sigue inactivo/despublicado.

## P3 — Backup fresco

`E:\VigilaTeh-backups\deploy-design-retry-20261015-135005`

- DB `traccar.dump`: 47,128,596 bytes; PGDMP, catálogo pg_restore y SHA-256 remoto/local iguales.
- Web: 6,011,265 bytes.
- Sidecar: 143,296 bytes.
- n8n: export completo de workflows y backup consistente SQLite; ambos extraídos del tar privado y con `N8N-SHA256SUMS` individual. Archivo n8n: 2,807,418 bytes.
- Systemd previo, imagen anterior etiquetada y bundle Git verificado.

Directorios locales privados; archivos sensibles remotos con 600. `BACKUP-SHA256SUMS` y `FINAL-SHA256SUMS` cubren la entrega. Rollback disponible en `ROLLBACK-DESIGN-RETRY.ps1`; no se ejecutó en este intento.

## P4 — Deploy

018 y 019 ya estaban registradas. **No se reaplicaron**, ni se creó otra migración. Se mantienen 22 tablas con RLS forzado.

Se copió el runtime permitido, se reconstruyó solo `crm-api` y se ejecutó `up -d --no-deps crm-api` con:

- `/opt/vigilateh-whatsapp/docker-compose.yml`
- `/opt/vigilateh-whatsapp/docker-compose.override.yml`
- `/opt/vigilateh-whatsapp/docker-compose.android.yml`

Health 200 y `firebaseFile:true`. Sincronización de compatibilidad de vencimiento nativo mediante API: conserva fecha lógica y permite login/gracia/suspensión; sin modificar `disabled`, dispositivos ni ingestión.

Web publicado con rsync `--no-perms --no-owner --no-group`; owner del destino, directorios 755 y archivos 644. `sudo -u traccar test -r` aprobado. **476 archivos verificados por SHA-256** contra el build. APK no reconstruido, subido ni probado.

| Bloque | Estado productivo |
| --- | --- |
| B1 — Notificaciones 24 h | Evidencia previa conservada; sin pruebas de envío nuevas. |
| B2 — Auditoría | Publicado: cuatro KPIs, integridad real, filtros, colores e inspección. Validación visual de Miguel pendiente. |
| B3 — Georutas | Publicado: lista 320 px, tarjetas, mapa e historial. Validación visual de Miguel pendiente. |
| B4 — Manager | Publicado: cuatro tabs y edición limitada asignada. Validación con sesión Manager pendiente. |
| B5 — Recordatorios/suspensión | Código publicado; dry-run aprobado; timers instalados pero apagados por instrucción. No se afirma automatización diaria activa. |
| B6 — Ayuda editable | Publicado: endpoint público 200, 34 preguntas en DB, editor exclusivo Super y caché/Markdown seguro. Contenido y sesión real pendientes. |

## P5 — Dry-run

Comando ejecutado dentro del sidecar: `node service-job.js dry-run`. Transacción `READ ONLY`; no inicializa Firebase ni Evolution. Un detalle adicional de solo lectura lista los usuarios elegibles y coincide con sus conteos.

Fecha México: **2026-10-15**. Usuarios elegibles: **2**. Recordatorios: **0**. Suspendibles: **0**. Escrituras, mensajes y pushes: **0 / 0 / 0**.

| Usuario | Vencimiento México | Recordatorio hoy | Se suspendería |
| --- | --- | --- | --- |
| 16 — Romero | Sin fecha configurada | Ninguno | No |
| 17 — Ana Morales | 2026-11-14 | Ninguno | No |

Romero no tiene fecha configurada: no se inventa vencimiento ni se le envía recordatorio. No hay usuarios afectados hoy. Los tres timers nuevos (`vigilateh-service-reminders`, `vigilateh-service-suspend`, `vigilateh-service-deliver`) permanecen **disabled / inactive**, incluso con cero suspendibles. Se espera decisión de Miguel sobre su activación. Las tres automatizaciones anteriores no se alteraron.

La suspensión calculada por el BFF y la reactivación por pago pertenecen al código publicado. Apagar los timers evita la generación/entrega diaria programada; no elimina las comprobaciones de acceso de la aplicación ni equivale a deshabilitar toda operación legítima iniciada por un usuario.

## P6 — Smoke

| Ruta sin sesión | HTTP |
| --- | --- |
| `/` | 200 |
| `/api/server` | 200 |
| `/api/help/content` | 200 |
| `/api/billing/kpis` | 401 |
| `/api/devices` | 401 |
| `/api/super/tenants` | 401 |
| `/api/super/help/categories` | 401 |
| `/api/me`, `/api/me/reminders`, `/api/manager/devices/263` | 401 |

Traccar activo, mismo PID, sin reinicio. Tres GPS, membresías, teléfonos y tokens push preservados por comparación. Posiciones antes/después: 1,187,737 / 1,187,737; no se observó una posición nueva en la ventana. No se tocó demo, puertos GPS ni ingestión. Auditoría: 178 eventos / cero roturas, verificación real.

Lint global y build/PWA verdes. Tres pruebas focalizadas aprobadas (calendario, guard y nuevo dry-run). Las 72 pruebas backend y 30 de integración del cierre anterior siguen como evidencia de B1–B6; no se declaran ejecutadas nuevamente en este reintento. Sin pruebas autenticadas que creen usuarios o modifiquen clientes productivos.

Evidencia: [design-retry-validation-20261015.json](design-retry-validation-20261015.json). Referencias y capturas QA locales: [reporte de los seis bloques](DESIGN-REMINDERS-HELP-20261015.md); su estado de rollback es histórico y queda reemplazado por este despliegue.

## P7 — Pendientes para Miguel

- **P1:** decidir activación de los tres timers. Hoy no hay suspendibles. Antes de activarlos, repetir dry-run y revisar destinatarios/vencimientos.
- **P1:** validar con su sesión Auditoría, Georutas, edición Manager y Ajustes → Ayuda, en desktop y Android.
- **P1:** confirmar recordatorio real en el próximo evento aplicable, después de la activación autorizada; no simular ni reenviar pruebas.
- **P2:** decidir si Romero debe tener vencimiento; hoy no está configurado. No se cambió por suposición.
- **P2:** editar respuestas pendientes y contactos en Ajustes → Ayuda. Las 34 preguntas se conservaron; email de soporte vacío hasta que Miguel lo defina.
- **P2:** observar nuevas posiciones con un vehículo que esté reportando; no enviar comandos de motor para verificarlo.

**Resultado: deploy OK; timers OFF; sin envíos de prueba.**
