# Backup Fase B — Paso 3 — 07/10/2026

## Resultado: VERIFICADO; parada tras restore local

[VERIFICADO] Ambos dumps se descifraron mediante age v1.3.2 y se restauraron en PostgreSQL locales aislados. Conteos EXACTOS: Traccar/CRM 12/12 y Evolution 37/37 contra los mismos snapshots del Paso 1. Tres consultas CRM de lectura funcionaron. No SSH, llamadas a producción ni sesión WhatsApp.

## Preparación y aislamiento

- E: libre antes/después: 156036395008 bytes (~145.32 GiB), superior a 20 GiB.
- Docker Engine 29.8.2; imágenes postgres:16-alpine y postgres:15-alpine ya disponibles. No pull necesario.
- Identidad age local indicada por Miguel; exclusivamente leída por el proceso age, no impresa/copied por el controlador.
- Contenedores con --network none, sin puertos publicados. Es más restrictivo que puertos locales aleatorios: no rutas de red hacia producción y acceso SQL sólo por docker exec.
- Bases nuevas restorecheck, volúmenes exclusivos temporales; PostgreSQL trust sólo en contenedores aislados sin red.
- Pipe binario age --decrypt → docker exec -i pg_restore. Cero archivos .dump en claro. Datos restaurados únicamente en volúmenes temporales Docker.
- pg_restore --exit-on-error --no-owner --no-privileges: validación de datos/esquema, NO restauración de ownership/ACL originales.
- SHA-256 antes y después: Traccar 091502fdb22a8b36cdc23aa4ddb9afc100b20d810f0520f5edc2891d455a7d36; Evolution 17588848ec5964b32b9364e77d64c24593ae3b31e9ed2a4150c70036da879bd8. Ambos coinciden con Paso 1.

## Tiempos medidos

| Contenedor | PG | Descifrado + pg_restore (s) | Conteos | pg_restore --list |
|---|---:|---:|---|---|
| vigilateh-restore-63c17dcda9-traccar | 16 | 14.172 | 12/12 OK | OK, 299 entradas TOC |
| vigilateh-restore-63c17dcda9-evolution | 15 | 1.313 | 37/37 OK | OK, 202 entradas TOC |

[VERIFICADO] Cronómetro monotonic: desde inicio del pipeline de descifrado hasta cierre exitoso. Estos son tiempos de recuperación **de datos** en contenedores ya listos; excluyen creación/inicialización, hashes, --list, validaciones y limpieza. [NO DETERMINADO] RTO integral de servicio (frontend/CRM/Evolution/n8n), reconstrucción desde cero del host e inicio de WhatsApp; no se probaron.

### Incidencia del primer intento

El primer pg_restore PG16 terminó exitosamente en 45.344 s, pero el control posterior --list abortó por age exit=1 con pg_restore exit=0. El controlador cerraba el extremo de lectura; --list consume sólo la cabecera del archivo y terminaba antes que age. Python también emitió ValueError: read of closed file al intentar communicate sobre stdout cerrado.

Se eliminaron su contenedor vigilateh-restore-bf896f4e7c-traccar y volumen vigilateh-restore-bf896f4e7c-traccar-data. Se corrigió exclusivamente el controlador auxiliar local: tras terminar el consumidor se drena el resto del pipe en chunks RAM descartados y se verifica age exit=0. Segundo intento completo exitoso; no cambios de dumps, SQL de producción ni fixes de tamaño/versión. Variación de tiempos no constituye benchmark representativo.

## Validación de conteos

### Traccar/CRM — snapshot 00000017-00037AB9-1

| Tabla | Baseline | Restaurado | Estado |
|---|---:|---:|---|
| tc_positions | 1176076 | 1176076 | OK |
| tc_users | 4 | 4 | OK |
| tc_devices | 3 | 3 | OK |
| tc_events | 3424 | 3424 | OK |
| tc_crm_clients | 1 | 1 | OK |
| tc_crm_client_devices | 2 | 2 | OK |
| tc_crm_messages | 1 | 1 | OK |
| tc_crm_deals | 1 | 1 | OK |
| tc_crm_tickets | 0 | 0 | OK |
| tc_crm_reminders | 2 | 2 | OK |
| tc_crm_invoices | 2 | 2 | OK |
| databasechangelog | 36 | 36 | OK |

### Evolution — snapshot 00000006-0002824C-1

| Tabla | Baseline | Restaurado | Estado |
|---|---:|---:|---|
| Chat | 0 | 0 | OK |
| Chatwoot | 0 | 0 | OK |
| Contact | 0 | 0 | OK |
| Dify | 0 | 0 | OK |
| DifySetting | 0 | 0 | OK |
| Evoai | 0 | 0 | OK |
| EvoaiSetting | 0 | 0 | OK |
| EvolutionBot | 0 | 0 | OK |
| EvolutionBotSetting | 0 | 0 | OK |
| Flowise | 0 | 0 | OK |
| FlowiseSetting | 0 | 0 | OK |
| IntegrationSession | 0 | 0 | OK |
| Kafka | 0 | 0 | OK |
| Label | 0 | 0 | OK |
| Media | 0 | 0 | OK |
| N8n | 0 | 0 | OK |
| N8nSetting | 0 | 0 | OK |
| Nats | 0 | 0 | OK |
| OpenaiBot | 0 | 0 | OK |
| OpenaiCreds | 0 | 0 | OK |
| OpenaiSetting | 0 | 0 | OK |
| Proxy | 0 | 0 | OK |
| Pusher | 0 | 0 | OK |
| Rabbitmq | 0 | 0 | OK |
| Sqs | 0 | 0 | OK |
| Template | 0 | 0 | OK |
| Typebot | 0 | 0 | OK |
| TypebotSetting | 0 | 0 | OK |
| Webhook | 0 | 0 | OK |
| Websocket | 0 | 0 | OK |
| Instance | 1 | 1 | OK |
| Session | 1 | 1 | OK |
| Message | 484 | 484 | OK |
| MessageUpdate | 2084 | 2084 | OK |
| IsOnWhatsapp | 3 | 3 | OK |
| Setting | 1 | 1 | OK |
| _prisma_migrations | 57 | 57 | OK |

## Lecturas funcionales CRM

[VERIFICADO] Todas dentro de BEGIN READ ONLY / COMMIT, salida sólo COUNT, sin filas personales:

1. Clientes con dispositivos y usuario Traccar mediante jsonb_agg(DISTINCT jsonb_build_object(...)) FILTER, GROUP BY c.id, basado en deploy/crm-api/server.js: 1 resultado agregado.
2. Mensajes unidos a clientes por client_id: 1.
3. Facturas unidas a clientes por client_id: 2.

Las siete tc_crm_* y traccar_user_id quedaron accesibles. [NO DETERMINADO] Pruebas HTTP, UI, autorizaciones, escritura funcional y callbacks WhatsApp; deliberadamente no se levantó el stack completo.

Evolution: sólo PostgreSQL y lecturas COUNT de sus 37 tablas. No servicio Evolution ni conexión de Session restaurada a WhatsApp real.

## Limpieza comprobada

[VERIFICADO] Ambos contenedores y sus dos volúmenes temporales eliminados; también se eliminaron los del intento previo. Verificación docker ps -a / docker volume ls filtrados por etiqueta vigilateh.restore: sin resultados.

[VERIFICADO] Cero archivos .dump creados; no residual de dump que borrar. .age originales, configs y exports n8n intactos: sólo ambos dumps fueron leídos en este Paso 3. Eliminar volúmenes no equivale a borrado forense seguro de bloques del disco virtual Docker; [NO DETERMINADO] remanencia física recuperable. No se solicita ni ejecuta borrado amplio del disco Docker.

Metadatos no sensibles conservados fuera del repo:
- C:\Users\Miguel\Documents\Codex\2026-09-12\hol\restore-step3-result.json
- Controlador local: C:\Users\Miguel\Documents\Codex\2026-09-12\hol\restore-step3.py
El controlador no contiene identidad privada ni datos de aplicación; no reejecutar automáticamente.

## Límites, pendientes y parada

- [VERIFICADO] Recuperabilidad de ambos dumps probada, con integridad age, listado TOC, restore y conteos.
- [NO DETERMINADO] Recuperación integral de configs, claves, sesiones y n8n; exports n8n crudos siguen sin prueba de importación.
- Paso 2 sigue PARCIAL: n8n-gastos abortado por latencia, no se reintentó.
- No conexiones remotas en este paso: estado actual del staging remoto NO REVALIDADO; no fue tocado.
- Sin Fase C, limpieza remota, automatización, instalación, cambios de configuración, commits o push.
- PARAR. Siguiente acción requiere instrucción nueva de Miguel.

