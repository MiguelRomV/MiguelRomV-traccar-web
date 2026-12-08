# Diseño, recordatorios y ayuda editable — 2026-10-15

**Código local completado en seis commits. Deploy NO completado: rollback verificado por HTTP 404 del nuevo webhook n8n.**

Cierre técnico: 2026-10-15T13:36:52-06:00. Rama `feat/super-admin-multitenant`; se conserva la rama de trabajo existente. Sin push. Producción conserva la versión anterior; no se afirma que las nuevas pantallas estén publicadas.

| Bloque | Local | Producción |
| --- | --- | --- |
| B1 — Notificaciones 24 h | OK, evidencia revisada | OK: sin incidencia activa confirmada; WhatsApp 08:53 confirmado por Miguel. |
| B2 — Auditoría | OK: cuatro KPIs, integridad real, filtros, colores e inspección derecha | Versión anterior tras rollback. |
| B3 — Georutas | OK: lista 320 px, tarjetas, mapa, waypoints e historial | Versión anterior tras rollback. |
| B4 — Manager | OK: cuatro tabs y edición de cinco campos asignados | Versión anterior tras rollback. |
| B5 — Recordatorios/suspensión | OK técnico: dedup, ACK, fechas México, guard, pago y canales | PARCIAL: 018 aplicada; runtime/timers revertidos o no instalados. |
| B6 — Ayuda editable | OK técnico: DB, CRUD Super, orden, soporte, caché y Markdown seguro | PARCIAL: 019/34 preguntas sembradas; runtime/web revertidos. |
| Deploy | FALLO de guarda, una sola prueba | Rollback OK; sin reintento. |

## Commits locales

- `6ef66a8a` — Notificaciones: verificación de logs 24h.
- `2c030d58` — Auditoría: diseño profesional según referencia.
- `2c8ca1a0` — Georutas: diseño profesional según referencia.
- `6c11b0a8` — Manager: barra completa + edición limitada de vehículos.
- `d7a71f97` — Facturación: recordatorios + suspensión automática por vencimiento.
- `2474b03c` — Ayuda: contenido editable desde Súper Admin (DB).

## Referencias y validación visual

Se usaron las dos imágenes entregadas por Miguel, guardadas en `docs/ref/auditoria.png` y `docs/ref/georutas.png`.

- [Auditoría: referencia / antes / después](screenshots/design-reminders-help-20261015/audit-comparison.png).
- [Georutas: referencia / antes / después](screenshots/design-reminders-help-20261015/georoutes-comparison.png).
- [Editor de ayuda](screenshots/design-reminders-help-20261015/help-editor-after.png), [widget](screenshots/design-reminders-help-20261015/help-widget-after.png).
- [Manager](screenshots/design-reminders-help-20261015/manager-after.png), [recordatorio](screenshots/design-reminders-help-20261015/reminder-after.png), [suspensión](screenshots/design-reminders-help-20261015/suspended-after.png).

Chrome local a 1440/375/414 px: auditoría/exportación/filtros; georutas/wizard/drag/mapa; Manager/cinco campos/tamaño; ACK bloqueante/suspensión; ayuda/editor/keywords/reordenamiento/caché/HTML inerte. Sin errores de página. Son fixtures locales: no representan registros o una sesión autenticada productiva de Miguel. Una captura antes/después por vista; comparativas separadas sin repetir capturas por ancho.

El diseño sigue la distribución de las referencias con componentes de la plataforma. Difieren densidad, tipografía, datos y algunos badges; no se declara una reproducción píxel por píxel. Contadores e integridad no se fijan para imitar la imagen: proceden de consultas/verificación real.

## Pruebas

- Lint global: verde, cero warnings. 452 archivos de `src` UTF-8 sin errores.
- Build/PWA: verde. Aviso no bloqueante de importación estática/dinámica compartida de DevicesPage; no afecta la compilación.
- Backend: 72 aprobadas, 0 fallos; una prueba de PostgreSQL del archivo de reglas se omite porque requiere su configuración independiente.
- Integración PostgreSQL 16 aislado: 30 aprobadas, 0 fallos, sin omisiones.
- 018 y 019 ejecutadas dos veces en QA; semillas con `ON CONFLICT DO NOTHING` conservan ediciones y evitan duplicados.
- Pruebas de Manager: extra 400, fuera de alcance 404, rol incorrecto 403; escritura nativa bloqueada y auditoría verificada.
- Suspensión: login permitido; APIs protegidas 403 `SUSPENDED`; `/me`, ayuda y logout permitidos. Pago y limpieza del flag en la misma transacción.
- Envíos locales con transporte controlado: push primero, fallback n8n/WhatsApp, teléfono resuelto en servidor, dedup y prueba firmada sin envío.
- Ayuda: solo Super modifica; lectura pública activa; RLS impide escritura de Admin; soft-delete y borrado real confirmado; Markdown no ejecuta HTML ni enlaces `javascript:`. Caché cinco minutos y último contenido válido sin red.

## Vencimiento y compatibilidad

Traccar 6.15.3 rechaza el login con `expirationTime` vencido. Para permitir gracia y login suspendido, 018 conserva el vencimiento lógico en `attributes.serviceExpirationTime`, marca `serviceBillingManaged=true` y deja `expirationtime` nativo NULL solo en miembros no Super con vencimiento. El BFF aplica el calendario México y el acceso; no se usa `disabled` ni se modifican dispositivos/ingestión.

Fuentes oficiales: [LoginService 6.15.3](https://raw.githubusercontent.com/traccar/traccar/v6.15.3/src/main/java/org/traccar/api/security/LoginService.java), [Disableable 6.15.3](https://raw.githubusercontent.com/traccar/traccar/v6.15.3/src/main/java/org/traccar/model/Disableable.java).

El rollback restauró el vencimiento nativo del único usuario convertido mediante la API nativa, con actualización de caché y sin reiniciar Traccar. No se restauró toda la DB: eso perdería posiciones GPS recibidas durante el despliegue. Las tablas/migraciones aditivas quedan registradas; no generan envíos sin runtime/jobs nuevos.

## Deploy y guarda disparada

Backup fresco: `E:\VigilaTeh-backups\deploy-design-20261015-132902`. DB 47,082,209 bytes, cabecera PGDMP, catálogo `pg_restore --list`, SHA-256 verificado contra remoto; tars web/CRM/n8n/systemd y bundle Git verificado. Directorio local privado; archivos remotos sensibles con permisos 600.

Compose usados, solo servicio `crm-api`:

- `/opt/vigilateh-whatsapp/docker-compose.yml`
- `/opt/vigilateh-whatsapp/docker-compose.override.yml`
- `/opt/vigilateh-whatsapp/docker-compose.android.yml`

018 y 019 aplicadas en **una transacción**. Sidecar publicado y health 200. Sincronización de vencimiento nativo OK. Nuevo workflow `vigilatehServiceNotifications` importado en el proyecto propietario y publicado; inventario de los otros workflows y credenciales sin cambios, readiness 200.

**La única solicitud POST firmada a `http://127.0.0.1:5678/webhook/vigilateh-service-notifications` con `{"probe":true}` devolvió HTTP 404.** Archivo privado: `n8n-probe.log`. Publicación y readiness no bastaron para demostrar que el webhook estaba registrado. La causa del registro/ruta queda pendiente; no se asigna una causa no confirmada. No hubo mensajes reales de prueba, generación de recordatorios, prueba con cliente, ni reintentos.

Se detuvo antes de aplicar el frontend, antes del smoke autenticado y antes de instalar/activar los tres timers nuevos. Rollback: nuevo workflow despublicado/inactivo, native expiry restaurado, sidecar imagen anterior, web anterior por hash. Los seis archivos de units nuevos no existen en `/etc/systemd/system`; los tres timers anteriores siguen activos.

## Estado final verificado de producción

| Guarda tras rollback | Resultado |
| --- | --- |
| Web / servidor / Cobro sin sesión | 200 / 200 / 401 |
| Dispositivos / WhatsApp sin sesión | 401 / 401 |
| Web coincide con backup | 478 archivos, hash por archivo igual |
| Sidecar | Imagen anterior exacta `sha256:8779128f60c65d5742c5cc705c19f6ae820384cbfa1ce7e605970e24f0f5e645` |
| Traccar | Activo, mismo PID, sin reinicio |
| GPS / membresías / teléfonos / tokens push | Conservados; GPS IDs 1, 262, 263 |
| Workflow GPS y credenciales n8n | Sin cambios |
| Cron legacy Cobro | Inactivo y despublicado |
| Nuevo workflow servicio | Inactivo y despublicado |
| Migraciones | 018 y 019 registradas; 22 tablas con RLS forzado |
| Ayuda / recordatorios / envíos nuevos | 34 preguntas / 0 recordatorios / 0 entregas |
| Posiciones antes / después | 1,187,737 / 1,187,737 |

No llegaron posiciones nuevas en esta ventana; se verificó servicio/proceso y preservación de datos, **no** una transmisión real nueva. La prueba de movimiento se mantiene pendiente. El APK 1.0.3 no se modificó; la verificación HTTP/hash del APK en este intento no llegó a ejecutarse por la guarda anterior.

Evidencia saneada: [design-deploy-validation-20261015.json](design-deploy-validation-20261015.json). Logs y scripts completos quedan en el backup privado. No se copiaron secretos al reporte.

## Pendientes para Miguel

| Prioridad | Qué falta / por qué | Acción para desbloquear |
| --- | --- | --- |
| P1 | Despliegue detenido por webhook 404; estas seis mejoras aún no están publicadas. | Revisar en n8n el registro/ruta del nuevo Service Webhook y logs privados `n8n-apply.log`/`n8n-probe.log`; corregir y validar en entorno controlado. Autorizar un nuevo intento con backup fresco. El preflight deberá aceptar 018/019 ya registradas y verificar su estado, no exigir otra vez 017 ni duplicar migraciones. |
| P1 | Smoke productivo Manager extra 400 y suspended 403 no ejecutado. | Después del webhook y nuevo deploy, ejecutar las guardas preparadas; la cuenta temporal de QA no llegó a crearse. |
| P1 | Recepción real de recordatorio/push de servicio y corrida 08:00/00:00 no verificadas. | Después del despliegue exitoso, observar el próximo día aplicable y confirmar entrega en el receptor. No simular vencimientos de clientes ni reenviar por suposición. |
| P2 | Respuestas conservadas contienen texto pendiente y soporte email vacío. | Cuando esté publicado: Ajustes → Ayuda, editar respuestas/keywords/contactos y guardar. Las 34 entradas actuales se conservaron. |
| P2 | Validación visual con sesiones reales Super/Manager y Android. | Revisar Auditoría, Georutas, editar vehículo y Centro de ayuda tras el nuevo deploy. Capturas actuales son QA local. |
| P2 | Ingestión nueva no observada en la ventana. | Con un vehículo reportando normalmente, verificar nueva posición/fecha; no enviar comandos de motor. |

**Detenido por guarda real, con producción restaurada. No se volvió a intentar el deploy.**
