# VigilaTeh — siete fixes (2026-10-15)

Rama real: `feat/super-admin-multitenant`. Deploy técnico completado en https://vigilateh.duckdns.org. Siete commits separados, sin push. No se cambió demo, Nginx, teléfono de ningún usuario ni preferencias productivas. La confirmación humana de recepción y la validación autenticada final siguen pendientes.

| Bloque | Estado | Evidencia y resultado |
| --- | --- | --- |
| 1 — 403 Súper Admin | OK técnico | Alcance global comprobado en DB; credencial de servicio para dispositivos, posiciones, eventos, reportes y comandos; no se confía en atributos enviados por cliente. Tests HTTP confirman credenciales y revocación. |
| 2 — Auditoría | OK técnico | Cuatro KPIs clicables, filtros compactos, categorías por color, fecha ordenable y panel de inspección. Date se serializa a ISO antes del enmascarado, evitando convertirlo en `{}` y producir Invalid Date. |
| 3 — Georutas | OK técnico | Lista izquierda de 320 px, detalle/mapa/historial a la derecha, tabs con contadores y adaptación móvil. Waypoints se pueden agregar, arrastrar y borrar. |
| 4 — Editar vehículo | OK técnico | Nombre, IMEI inmutable, modelo, teléfono, grupo, cliente, tipo/color/tamaño y notas. PATCH administrativo valida empresa/permisos, conserva atributos y registra device.edit. |
| 5 — Mensajes de auditoría | OK técnico | Severidad con emoji, descripción de negocio, actor/empresa/fecha y revisión manual; sin identificadores de regla opacos ni JSON técnico. Mantiene deduplicación y política de alertas. |
| 6 — Notificaciones | PARCIAL | Guardado de las ocho alertas en un lote, verificación y compensación probados. Workflow productivo actualizado. Una ignición simulada aceptada por WhatsApp; recepción humana pendiente. Push: 0 envíos por falta de suscripción ignitionOn/firebase en la cuenta receptora, aunque tiene token válido. |
| 7 — Manager | OK técnico | Scope directo/grupos en REST y WebSocket; geocercas y avisos de GPS asignados, rutas propias, reportes/export auditados, rápidos y espejo. Bloqueadas operaciones administrativas. Revocar asignación oculta GPS/estados y bloquea edición. |

## Commits

1. `29c28a85` — Súper Admin: acceso universal a dispositivos sin 403.
2. `867e0f8d` — Auditoría: restaurar diseño compacto + fix Invalid Date.
3. `07fe6501` — Georutas: restaurar diseño con tabs + panel lateral + historial.
4. `2803a00c` — Dispositivos: modal completo de edición.
5. `835abef1` — Auditoría: mensajes de alerta explicativos + emoji por severidad.
6. `d44f4281` — Notificaciones: fix guardado completo + verificar entrega.
7. `971b859b` — Permisos: Manager con acceso a geocercas/georutas/comandos rápidos.

En el último bloque se normalizó también el status CHAR(8) devuelto por PostgreSQL al mapa global: `online  ` se convierte en `online`. Prueba de regresión aprobada. Las flags readonly/can_geofence/limitCommands/disableReports/allowExport siguen siendo restricciones adicionales, sin elevar permisos almacenados.

## Diagnóstico de notificaciones y prueba única

El guardado anterior escribía permisos nativos desde el navegador. En el banco aislado se reproduce `POST /api/permissions` con deviceId/notificationId → HTTP 403, respuesta `{"error":"unsupported_permission_scope"}`. No se presenta esta reproducción como una captura Network de la sesión productiva de Miguel. Ahora el navegador hace una sola operación autenticada:

```json
{"devices":[{"deviceId":263,"events":["ignitionOn","ignitionOff","deviceOnline","deviceOffline","geofenceEnter","geofenceExit","alarm","commandResult"]}]}
```

`POST /api/notification-preferences` → 200; respuesta con `matrix` verificada, todos los eventos true. La integración verifica ocho registros `web,firebase`, relaciones reales, apagado, aislamiento de tenant y compensación ante error. Chrome verifica un POST único y toast de éxito en 1440/375/414. Esas escrituras usan fixtures/base aislada, no preferencias productivas. El nuevo endpoint amplía exclusivamente su límite JSON; los demás mantienen el límite previo. El flujo v2 y los avisos específicos de geocerca tienen precedencia explícita y no se pisan.

La revisión productiva previa encontró ejecución 5450, ignitionOff, aceptada esta mañana; el workflow estaba publicado y funcionando. La falta de recepción no se atribuye a un fallo general de n8n sin evidencia.

Tras desplegar se ejecutó **una** ignición simulada a las 08:53:05 de México, webhook HTTP 200, ejecución n8n **5471/success**. El nombre del vehículo incluía “PRUEBA SIMULADA”. No se mandó un comando al GPS, no se modificó el motor ni se insertó un evento/posición ficticia en Traccar. WhatsApp aceptó un envío al usuario 16, teléfono terminado en **…3478**, con suscripción vigente. No se afirma entrega leída en el teléfono. Usuario 1 mantiene su teléfono …3478 y WhatsApp OFF con vigencia vencida; la cuenta activa de la prueba es otra. Push respondió sent=0: el usuario 16 tiene un token FCM válido, pero cero notificaciones ignitionOn con canal firebase. No se cambiaron sus preferencias ni se repitió el envío.

## Validación y capturas

- `npm run lint`: verde, sin warnings; control UTF-8: 447 archivos, cero errores.
- `npm run build`: verde. Backend: 68 pruebas aprobadas; 18 integraciones omitidas únicamente en la corrida sin DSN. Corrida PostgreSQL/HTTP aparte: 26 aprobadas, cero omitidas/fallidas.
- Chrome con fixtures locales: Auditoría por rol/URL/CSV/PDF, edición completa, ocho alertas con guardado único, mapa/wizard/waypoints y Manager; todos en 1440, 375 y 414 px, sin errores de runtime ni desborde horizontal.
- Chrome público productivo: login, recursos y runtime sin errores en los mismos tres tamaños. No se introdujeron credenciales; esto no certifica pantallas autenticadas de producción.
- Comparativas antes/después de Auditoría y Georutas en `screenshots/seven-fixes-20261015/comparison-*.png`. El “antes” corresponde al QA del repositorio del 14 de octubre. El texto mencionaba imágenes de referencia, pero no se adjuntaron esas imágenes; se implementó la especificación escrita. No se afirma comparación exacta con referencias ausentes.

## Deploy y rollback

Backup fresco privado: `E:/VigilaTeh-backups/deploy-seven-fixes-20261015-084735`. Dump PGDMP validado con pg_restore --list, SHA-256 local/remoto, web y sidecar, imagen anterior, copia de n8n/SQLite, unidades y bundle verificado. No hubo migración nueva ni reaplicación de 017. Los timers existentes se conservaron activos.

Web anterior: `/opt/traccar/web.bak-20261015-084735`. Sidecar anterior: `/opt/vigilateh-whatsapp/crm-api.bak-20261015-084735`. Publicación con rsync --no-perms --no-owner --no-group, owner del destino, directorios 755, archivos 644 y legibilidad del usuario traccar. Hashes coinciden: **478 archivos web y 58 runtime**.

Rollback preparado: `E:/VigilaTeh-backups/deploy-seven-fixes-20261015-084735/ROLLBACK-SEVEN-FIXES.ps1`. La sintaxis Bash y PowerShell se verifica sin ejecutar la restauración. Restaura frontend, imagen/código del sidecar y workflow exacto previo. No restaura la DB completa para evitar perder posiciones nuevas.

Smoke: web/server/health/version/APK 200; billing/devices/super/users/audit/georoutes/notification-preferences/device-editor/options 401 sin sesión. POST de traslado no autenticado 401. Conservados tres GPS, membresías, teléfonos y tokens FCM; Evolution open, Firebase montado, APK 1.0.3 y SHA original. Diecisiete tablas con RLS forzado, cinco tablas Georutas con owner traccar, timers Georutas/audit verify/audit alerts activos, job exit 0. Cadena: 119 eventos, cero roturas al verificar. Existía una georuta real: no se crearon rutas de prueba productivas. Cron de Cobro continúa inactivo y sin publicar.

Evidencia resumida sin secretos: `seven-fixes-deploy-validation-20261015.json`. Los logs, dumps, archivos de workflows y ayudas de rollback con contenido privado están solo en el backup restringido de E:.

## Pendientes para Miguel

| Prioridad | Qué falta / causa | Acción exacta |
| --- | --- | --- |
| P1 | Confirmar recepción física del WhatsApp aceptado en 5471 | Revisar el chat del teléfono …3478: mensaje de MOTO DT150 con “PRUEBA SIMULADA”, alrededor de 08:53 del 15 de octubre. No reenviar automáticamente. |
| P1 | Push de ignición: token APK válido, suscripción firebase ausente en usuario 16 | Con esa cuenta, abrir Notificaciones por Vehículo → MOTO DT150 → activar Ignición encendida (o Seleccionar todas) → Guardar. En Android permitir avisos de VigilaTeh. En el próximo evento real comprobar recepción. No se requiere nueva credencial Firebase. |
| P1 | Validación autenticada productiva de los siete bloques | Súper Admin: seleccionar MOTO DT150 y consultar historial/comandos; abrir Auditoría/Georutas/Editar vehículo, guardar alertas deseadas. Manager: comprobar solo sus GPS/rutas, geocercas, reportes/export y rápidos; intentar rutas administrativas debe denegar. Cancelar comandos sin enviarlos para revisar UI. |
| P2 | Comparación con imágenes visuales originales ausentes | Facilitar las imágenes mencionadas si se necesita una comparación exacta adicional. Las comparativas actuales usan la versión anterior del repositorio. |
| P2 | SMTP y Nova siguen sin configuración, pendiente previo | Mantener entrega manual de invitaciones; configurar sus credenciales en archivo privado cuando se quiera activar esos servicios. No bloquea esta entrega. |

Las pruebas de cruce real de geocerca, recorrido real de georuta y recepción de alertas de auditoría de entregas anteriores siguen pendientes; no se repitieron esas pruebas ni se cambiaron teléfonos. La selección masiva se verifica para la flota actual; el campo nativo de atributos de notificaciones mantiene varchar(4000), por lo que una flota de cientos de IDs requeriría particionar configuración o migrar ese límite antes de prometer ese volumen.
