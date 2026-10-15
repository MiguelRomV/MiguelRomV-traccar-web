# Cierre final — 15 de octubre de 2026

R1–R5 publicados. Backups verificados: `E:/VigilaTeh-backups/deploy-final-20261015-174003/`. Rollback web: `/opt/traccar/web.bak-20261015-174003`. Rollback CRM: `/opt/vigilateh-whatsapp/crm-api.bak-20261015-174003` y etiqueta de imagen conservada en el paquete privado. No se hizo push.

## Cambios y verificación

| Bloque | Estado | Resultado |
|---|---|---|
| R1 | OK | Propietarios de cualquier tenant, Súper Admin y cuenta 15 excluidos. NULL no genera recordatorio/suspensión. Dry-run de solo lectura: una elegible, Ana Morales, vencimiento 14/11; hoy cero recordatorios y cero suspendibles. |
| R2 | OK | Revalidación cada apertura; ETag, If-None-Match/304 y Cache-Control no-cache. Edición invalida caché. Fallback solo por fallo de red. Respuestas vacías/pendientes y categorías vacías ocultas; badge en editor y soporte de ancho completo. |
| R3 | OK | Cada KPI limpia filtros ajenos y aplica su predicado y día MX. Fallidos usa fallo. Hoy/7/30 inclusivos. Chips, limpieza, exportación y paginación conservan filtros; integridad con separadores. |
| R4 | OK | Backend TomTom→Photon→Nominatim; MX, sesgo al mapa, debounce 400 ms, mínimo 3 caracteres, caché. Geocercas nativas y waypoint; copia por empresa/cliente inactiva, sin vehículos/eventos, con advertencia al quitar referencias invisibles. Admin cruzado devuelve 403. Layout y etiquetas corregidos. |
| R5 | OK | Único ajuste global de DialogContent: padding superior 16 px y separación vertical 16 px. Manager, Admin, nueva georuta y soporte comprobados a 1440/375. |

Producción: consulta real de solo lectura `San Diego` devolvió 8 resultados mediante Photon (200), incluidos San Diego Chalma y Camino Viejo a San Diego. TomTom no está configurado; su clave opcional se mantiene solo en backend.

La política de [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) prohíbe autocompletado y limita a 1 petición/s: el autocompletado usa TomTom/Photon y Nominatim solo búsqueda explícita, con cola y User-Agent propio. [Photon](https://github.com/komoot/photon/blob/master/docs/api-v1.md) permite país y sesgo geográfico. Geocercas compatibles con círculo/polígono/línea y corredor de Traccar 6.15.3.

## Publicación y guardas

018/019 reconocidas como instaladas; no reaplicadas. 020 aplicada una vez en transacción junto con su registro. RLS habilitado y forzado. Sidecar levantado con los tres compose; firebaseFile=true. Frontend: 476 hashes coinciden, directorios 755, archivos 644, legible por Traccar. No cambios/reinicio de n8n ni APK. GPS conserva PID, dispositivos y membresías; teléfonos y tokens móviles sin cambios.

Smoke: `/`, `/api/server`, `/api/help/content` → 200; billing/devices/super-tenants/copy sin sesión → 401. La copia se probó sin sesión con Origin correcto; no crea datos. Ayuda pública confirma no-cache y 304, conserva una respuesta real visible de las 34 entradas existentes. Cadena de auditoría: 212 registros, 0 roturas.

Dry-run: 0 escrituras, 0 mensajes, 0 pushes. Cola de entrega vacía. Se habilitaron solo los temporizadores, sin ejecución manual de jobs. Próximos en México: suspensión **16/10/2026 00:00**, recordatorios **16/10/2026 08:00**; entrega cada minuto. Cron antiguo de facturación inactivo; workflows previos idénticos antes/después.

## Evidencia y límites

Lint sin advertencias y build verde. 78 unitarias pasan, 1 omitida por variable de entorno; 33 integraciones reales sobre PostgreSQL aislado pasan. Incluyen conteo KPI=total filtrado, límites de fechas MX, aislamiento RLS, geocercas y copia cruzada 403. Chrome automatizado a 1440/375 con fixtures locales: ayuda inmediata/304, KPIs/exportación, georutas/copia y modales. Capturas son QA local, no una sesión real de Miguel.

Una captura por ajuste visual: [ayuda](screenshots/final-adjustments-20261015/r2-help-live.png), [auditoría](screenshots/final-adjustments-20261015/r3-audit.png), [georutas](screenshots/final-adjustments-20261015/r4-georoutes.png), [modal móvil](screenshots/final-adjustments-20261015/r5-modal.png). Resultados estructurados en [validación](final-adjustments-validation-20261015.json).

## Pendientes para Miguel

- P1: validar con su sesión cada KPI/filtro de Auditoría; buscar San Diego, elegir geocercas y copiar en Georutas; editar Ayuda y reabrir; revisar modales.
- P1: completar/revisar las 34 respuestas en Ajustes → Ayuda. Las respuestas reales no se sobrescribieron.
- P1: confirmar primer recordatorio real cuando llegue; no simular ni enviar pruebas.
- P2 opcional: configurar TOMTOM_API_KEY privada en backend si se desea ese proveedor. Photon ya funciona.

Commits: a0a11013 (R1), 6d12bb61 (R2), b823728f (R3), 2af4ca42 (R4 funcional), bb042c81 (R4 layout), be6d6686 (R5).
