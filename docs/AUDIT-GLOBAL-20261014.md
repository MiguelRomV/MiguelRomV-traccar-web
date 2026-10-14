# Cinco mejoras: dispositivos, usuarios, auditoría, UI y GPS

Cierre técnico: 2026-10-14T16:37:29-06:00. Rama `feat/super-admin-multitenant`. Producción: https://vigilateh.duckdns.org. Web y sidecar publicados; sin push. No se cambió la demo, navegación del mapa, teléfonos ni APK.

## Estado por bloque

| Bloque | Estado | Resultado y límite |
| --- | --- | --- |
| 1 — Dispositivos Globales | OK técnico | Endpoint independiente del store del mapa, todos los tenants incluso si el Súper Admin no tiene membresía. IMEI, nombre, empresa, cliente, apariencia, última posición y estado persistido; filtros y Mover visible. Validación autenticada real pendiente. |
| 2 — Usuarios Globales | OK técnico | Todos los tenants y cuentas sin membresía. Baja lógica con ELIMINAR, revocación de accesos/sesiones y membresía; dispositivos/datos permanecen. Protegidos actor propio, Súper Admin, propietarios de empresas y cuentas internas. No se borró ningún usuario real para QA. |
| 3 — Auditoría | PARCIAL | Modelo, hash, catálogo, endpoints, UI y exportación publicados; detección programada activa. Entrega multicanal pendiente de conexión/configuración externa. |
| 4 — Diseño | OK técnico | Los seis paneles usan Paper/Toolbar/Divider, encabezado h6 y tipografía/colores del tema de Geocercas; capturas comparativas a 1440/375/414 px. Validación visual con sesión real pendiente. |
| 5 — Catálogo GPS | PARCIAL | Catálogo de 271 decodificadores y 266 protocolos con puertos del JAR 6.15.3, listeners atribuidos a Traccar, firewall host y pruebas TCP externas. OCI y funciones de cada hardware no pueden darse por comprobados. |

## Auditoría: subbloques

| Subbloque | Estado | Evidencia |
| --- | --- | --- |
| 3.1 Modelo | OK | 016 aplicada/registrada, propietario traccar, RLS forzado. Seis índices de consulta, además de PK y secuencia única. |
| 3.2 Catálogo | OK | Todas las acciones del prompt y acciones auxiliares audit.intent, command.request, auditoría de alertas/migración/denegaciones. Un catálogo no crea funciones de producto inexistentes, como suplantación o notas de crédito. |
| 3.3 Hash | OK | JSONB canónico con timestamp UTC, SHA-256, GENESIS y lock transaccional global; orden de cadena por event_number monotónico. 10 eventos y 0 roturas después del evento real de cierre de migración. |
| 3.4 Integración | OK con límite transaccional explícito | BFF login/logout/denegación/export; usuarios, empresas, dispositivos/movimientos/asignaciones, comandos, facturas/pagos y WhatsApp. Estado previo y cambios sanitizados; no se registran tokens, contraseñas, QR ni cuerpos de comandos personalizados. |
| 3.5 Verificador | OK | Timer diario 03:00 America/Mexico_City; verifica contenido, hash y enlace, registra/encola alertas. Siguiente ejecución diaria observada: 15 oct 09:00 UTC (03:00 local). |
| 3.6 UI/export | OK técnico | KPIs clicables, URL audit_*, filtros, 25/50/100, detalle, campos antes/después, relacionados, historial por entidad, integridad individual, CSV y PDF. QA con fixtures e integración real aislada; falta sesión real. |
| 3.7 Alertas | PARCIAL | Detección cada 5 min, umbrales del prompt, IP nueva, deduplicación y cola persistente. WhatsApp close; SMTP/Nova ausentes. No se fabricó una alerta ni se envió un mensaje de prueba real. |

La tabla tc_audit_events no permite UPDATE/DELETE/TRUNCATE desde la app. La escritura pasa por una función SECURITY DEFINER de alcance validado; las lecturas siguen RLS. Se probó alteración controlada solo como postgres en la DB aislada y su detección. Un administrador de PostgreSQL conserva privilegios de recuperación; append-only no equivale a almacenamiento externo inalterable.

Se usa event_number para serializar la cadena porque occurred_at puede ser histórico y retroceder al migrar datos. La UI siempre ordena fecha DESC. Se migraron 9 filas de tc_audit_log conservando su fecha/actor/origen/destino; no se inventaron estados anteriores ausentes. Se añadió un evento real de sistema para el cierre de 016. El historial legado de login se conserva en su tabla existente; no se presenta como importado íntegramente a v2.

### Acciones críticas y fallo de auditoría

El middleware escribe una intención duradera antes del handler: si falla, responde 503 y no ejecuta la acción. Mutaciones SQL críticas (movimientos/bajas y facturas/pagos) incluyen el evento en la misma transacción; los cambios nativos que admiten reversión tienen compensación. La prueba de fallo de preflight confirma cero escrituras nativas.

Un comando ya enviado a un GPS y un mensaje externo no pueden deshacerse con un rollback SQL. Se registra autorización antes de enviarlos; si falla exclusivamente el registro posterior, la respuesta puede indicar auditPending y se conserva la intención. Esto requiere reconciliar el resultado, nunca reenviar el comando a ciegas. No se probó corte/restablecimiento real ni se movió MOTO DT150 en esta entrega.

### Privacidad, roles y exportación

Súper Admin: lectura global sin máscara. Admin: solo su empresa, emails/teléfonos enmascarados. Soporte: permiso audit_support protegido y resuelto desde DB, lectura de su empresa sin eventos financieros ni sus campos; no concede otras facultades administrativas. Ninguna cuenta real recibió este permiso automáticamente. La migración reserva el atributo y retira valores preexistentes no provisionados, registrándolo si aplica.

CSV: metadatos en una sola celda de encabezado, escapado de fórmulas, SHA-256 del cuerpo CSV que sigue al primer CRLF (el encabezado con su propio hash se excluye). Integración recomputa y compara el hash. PDF: marca de agua, ID del reporte y referencia al hash de datos. La descarga genera audit.export. Las descargas de docs/screenshots son fixtures de QA, no exportaciones de datos reales.

## Endpoints

| Método/ruta | Alcance |
| --- | --- |
| GET /api/super/devices | Súper Admin; todos los tenants, búsqueda/empresa/estado. |
| GET /api/super/users | Súper Admin; todos los tenants, búsqueda/empresa/rol/estado. |
| DELETE /api/super/users/:id | Súper Admin; confirmation=ELIMINAR y protecciones de cuenta. |
| GET /api/super/audit | Súper Admin; filtros y KPIs globales. |
| GET /api/super/audit/options | Actores, catálogo y opciones. |
| GET /api/super/audit/:id | Detalle, relacionados e integridad. |
| POST /api/super/audit/export | format csv/pdf, filtros, metadatos y dataset. |
| GET /api/admin/audit | Admin/Soporte autorizado; empresa propia. |
| GET /api/admin/audit/options | Opciones del alcance autorizado. |
| GET /api/admin/audit/:id | Detalle limitado por empresa/rol. |
| POST /api/admin/audit/export | Exportación limitada por empresa/rol. |

El DELETE nativo de usuarios queda bloqueado para impedir saltarse la baja lógica. Los endpoints de movimientos/reset/asignación existentes conservan su autorización y ahora generan eventos v2.

## Verificación

- Lint global verde: UTF-8, 440 archivos, 0 errores; build Vite/PWA verde.
- Backend: 51 aprobadas, 12 omitidas por requerir integraciones/configuración; 0 fallos. Integración PostgreSQL/HTTP aislada: 19 aprobadas, 0 omitidas/fallos.
- Migración ejecutada en transacción y revertida en DB aislada: reserva segura de soporte e índice v2. Cadena concurrente (15 escritores), UTC/México, RLS, modificación prohibida, tamper detectado, scopes, bajas, compensación y exportación probados.
- Chrome/Playwright local: 1440, 375 y 414 px; listado global con store del mapa vacío, Mover, confirmación ELIMINAR (cancelada), filtros URL, detalle/export CSV/PDF, Admin y Soporte, sin pageerror/desbordamiento horizontal.
- Chrome de producción: login público en las tres medidas, web/server 200, sin errores de runtime/assets; sin introducir credenciales ni efectuar mutaciones. No sustituye la prueba autenticada de Miguel.
- Web: 474 archivos con SHA-256 idénticos al build, directorios 755/archivos 644 y legibilidad por traccar. Runtime del sidecar coincide por SHA-256 con fuente; la imagen contiene la migración corregida.
- Conservados: 3 GPS físicos, 5 membresías, teléfonos, tokens FCM, Firebase montado y APK 1.0.3/code3 con hash intacto. Doce tablas de aplicación con RLS forzado.
- Timers activos; verificador diario con notificación/cola, detector cada cinco minutos. Cadena final: 10 eventos / 0 roturas.

Smoke final sin sesión (401 es lo esperado para recursos protegidos):

```json
{
  "/": 200,
  "/api/server": 200,
  "/api/health": 200,
  "/api/super/devices": 401,
  "/api/super/users": 401,
  "/api/super/audit": 401,
  "/api/super/audit/options": 401,
  "/api/admin/audit": 401,
  "/api/admin/audit/options": 401,
  "/api/billing/kpis": 401,
  "/api/crm/clients": 401,
  "/api/admin/whatsapp/status": 401,
  "/api/app/version": 200,
  "/apk/vigilateh-latest.apk": 200
}
```

## UI y documento GPS

Comparativas y resultados: [capturas](screenshots/audit-global-20261014/README.md), [desktop](screenshots/audit-global-20261014/comparison-1440.png), [375 px](screenshots/audit-global-20261014/comparison-375.png), [414 px](screenshots/audit-global-20261014/comparison-414.png). Los controles responden a la función de cada panel; se comparten los elementos visuales de Geocercas sin alterar mapa/nav.

Catálogo: [GPS-SUPPORTED-DEVICES.md](GPS-SUPPORTED-DEVICES.md) e [inventario sanitizado](gps-production-inventory-20261014.json). Se corrigieron ejemplos de puertos frente al JAR: Coban gps103 5001 (TK103 variante 5002), GL200 5004 y Ruptela 5046; 5013 corresponde a H02. TCP externo conectó a 5009/5023, no a 5013/5055/5222. No se atribuye el bloqueo a OCI sin consultar sus reglas. No se enviaron payloads GPS ni SMS.

## Backups, deploy y rollback

Backup fresco: `E:/VigilaTeh-backups/deploy-audit-global-20261014-162920`. DB custom PGDMP + pg_restore --list, SHA-256 local/remoto, web/sidecar previos, imagen anterior etiquetada, bundle verificado y backup de unidades systemd. ACL local restringida a Miguel/SYSTEM; no contiene credenciales en este reporte.

Web anterior: `/opt/traccar/web.bak-20261014-162920`. Sidecar anterior: `/opt/vigilateh-whatsapp/crm-api.bak-20261014-162920`. Se usaron los tres Compose, recreando solo crm-api. rsync siempre --no-perms --no-owner --no-group y permisos explícitos; Nginx y Traccar nativo no se reiniciaron.

Se detectó una colisión de idx_audit_entity con el índice legado de 013: se renombró el índice nuevo a idx_audit_v2_entity, se aplicó, se actualizó la imagen del sidecar y se verificaron los seis índices. No se revirtió el historial ni se restauró una DB antigua.

Rollback disponible: `ROLLBACK-AUDIT-GLOBAL.ps1` dentro del backup. Bash y PowerShell pasan revisión de sintaxis, sin ejecutar restauración. Restaura web, imagen/código anterior y unidades previas. Conserva el esquema aditivo 016 y los eventos; no restaura automáticamente toda la DB para evitar perder posiciones nuevas. El dump permite recuperación dirigida.

## Commits locales

```
028df306 Auditoría: evitar colisión de índice con el historial anterior
e3f534e2 Docs: catálogo completo de equipos GPS soportados
7f3833b0 UI: unificar diseño de paneles Super Admin con Geocercas
205c32fc Auditoría v2: modelo, hash encadenado, catálogo, UI completa, alertas, exportación
2035d9b2 Usuarios Globales: eliminar + incluir usuarios de todos los tenants
bc4bff2f Dispositivos Globales: mostrar todos los vehículos de todos los tenants
```

## Pendientes para Miguel

| Prioridad | Qué falta / motivo | Acción exacta |
| --- | --- | --- |
| P1 | WhatsApp principal close; no entrega de alertas demostrada | Ajustes → WhatsApp → revisar/conectar la instancia principal vigilateh mediante QR si corresponde; confirmar open. No se reinició ni reconectó Evolution automáticamente. |
| P2 | Email de alertas sin SMTP | Configurar SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD y SMTP_FROM en el entorno privado del sidecar; recrear solo crm-api con los tres Compose y comprobar entrega autorizada. No pegar credenciales en chat. |
| P2 | Nova sin endpoint/credencial | Proveer NOVA_WEBHOOK_URL HTTPS y, si requiere, NOVA_WEBHOOK_SECRET. Adapter JSON estándar; confirmar contrato del receptor y recepción antes de marcar OK. |
| P2 | Prueba autenticada de nuevos módulos | Entrar como Súper Admin: ver los 3 vehículos/otros admins, revisar Eliminar sin borrar cuentas reales, auditoría/filtros/detalle/CSV/PDF. Como Admin, confirmar solo empresa propia. Revisar los seis paneles también en móvil. Usar entidades ficticias si se prueba una mutación. |
| P2 | OCI y puertos públicos restantes | OCI Console → VCN → Subnet → Security Lists/NSG: leer reglas/CIDR TCP 5009/5013/5023/5055/5222 y contrastar con firewall. No abrir puertos nuevos por suposición. |
| P2 | Marcas/funciones por hardware | Revisar Orbcomm/TK102 en ficha del fabricante; validar ignición/relé/IO por modelo, firmware e instalación. VL110C altitud continúa pendiente de firmware. |
| P2 | Documento de requisitos externo | No se encontró Requerimientos del módulo de Auditoría (VigilaTeh).txt; se implementó la especificación completa incluida en el prompt. Si contiene reglas adicionales, aportar su ruta para una revisión diferencial. |

No se enviaron mensajes ni comandos físicos de prueba. No se modificaron cron de cobro, Evolution/n8n, openintel, APK ni la demo. Los documentos/capturas untracked previos permanecen intactos.
