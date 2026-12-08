# VigilaTeh — Fase B, Paso 1: dumps cifrados y medición
Fecha: 07/10/2026, America/Mexico_City. **PARADA TRAS PASO 1; NO TRANSFERENCIA NI RESTORE.**

## 1. Alcance y resultado

[VERIFICADO] Miguel autorizó ejecutar ahora, fuera de la ventana original de 03:00, e instalar age/age-keygen en servidor si faltaban. Recipient público recibido y validado; no se solicitó, generó, leyó ni almacenó llave privada.

- [VERIFICADO] Exactamente **un pg_dump por base**, secuenciales: Traccar/CRM PG16.15 y Evolution PG15.19.
- [VERIFICADO] Pipe directo en RAM **pg_dump custom (-Fc, -Z 3) → age**; no archivo de dump en claro en disco.
- [VERIFICADO] Cliente pg_dump y age con nice 19 / ionice clase 3; en Evolution los dos controles de prioridad del dump se ejecutaron dentro del contenedor. El backend SQL PostgreSQL no queda limitado por nice del cliente.
- [VERIFICADO] Lock wait del dump: 5 segundos. Baseline: transacción REPEATABLE READ READ ONLY, statement_timeout 5s, lock_timeout 1s; sesión exportadora mantenida hasta acabar su dump.
- [VERIFICADO] Exit codes de pg_dump y age: 0 en ambos jobs; stderr/warnings de ambos pipelines: 0 líneas.
- [VERIFICADO] Los hashes se recalcularon en el origen después del proceso y coinciden con el manifiesto. No hay validación criptográfica de descifrado, listado pg_restore ni restore todavía.
- [VERIFICADO] Servicios Traccar, PostgreSQL16 y Nginx continuaron activos; los cuatro contenedores siguieron Up. Cero sesiones PostgreSQL con los application_name únicos de estos dumps al cierre.
- [NO DETERMINADO] Disponibilidad funcional autenticada, atraso de ingestión GPS, entrega WhatsApp, recuperación completa y RTO. El GET de lectura de /api/server no valida esos flujos.

## 2. Artefactos y tiempos reales

Staging protegido en servidor: `/var/tmp/vigilateh-step1-20261007-9tbnm5wb`; directorio 0700, dueño opc; ciphertext 0600, UID 1000.

| Base | Archivo dentro del staging | Bytes ciphertext | MiB | Tiempo pg_dump + cifrado |
|---|---|---:|---:|---:|
| Traccar/CRM | traccar.dump.age | 50,201,147 | 47.88 | 14.27 s |
| Evolution | evolution.dump.age | 192,081 | 0.18 | 0.41 s |

- Traccar: 2026-10-07T21:57:49.376436+00:00 → 2026-10-07T21:58:03.724530+00:00.
- Evolution: 2026-10-07T21:58:08.008435+00:00 → 2026-10-07T21:58:08.417615+00:00.
- Medición/staging: 2026-10-07T21:57:47.189252+00:00 → 2026-10-07T21:58:12.450371+00:00; [CALCULADO] 25.26 s, excluye instalación y muestreo previo.
- [VERIFICADO] `measurement.json` guarda snapshot IDs, conteos y métricas agregadas, sin filas de usuario ni secretos.
- [VERIFICADO] Cero archivos .partial al cierre; no se borraron artefactos ni se transfirieron backups.

SHA-256 del ciphertext:
- Traccar: `091502fdb22a8b36cdc23aa4ddb9afc100b20d810f0520f5edc2891d455a7d36`.
- Evolution: `17588848ec5964b32b9364e77d64c24593ae3b31e9ed2a4150c70036da879bd8`.

[NO DETERMINADO] Copia externa y SHA origen/destino: falta Paso 2. Estos dos archivos aún dependen del mismo servidor/volumen; **no equivalen a backup externo recuperable probado**.

## 3. Espacio y criterio de aborto

- [VERIFICADO] Preflight inicial del servidor: 146,291,916,800 B libres = [CALCULADO] 136.24 GiB.
- [VERIFICADO] Justo antes del primer dump, monitor informó 146,281,299,968 B libres = [CALCULADO] 136.24 GiB.
- [VERIFICADO] Umbral: 37,580,963,840 B = 35 GiB; staging máximo 12 GiB.
- [VERIFICADO] Menor espacio observado en muestras: 146,173,157,376 B = [CALCULADO] 136.13 GiB.
- [VERIFICADO] Al finalizar: 146,231,353,344 B = [CALCULADO] 136.19 GiB. Umbral nunca cruzado en las muestras.

[VERIFICADO] Latencia de control: GET **http://127.0.0.1:8082/api/server**, respuesta descartada, sólo código HTTP y duración. Baseline mediana 2.33 ms; aborto programado al superar **4.67 ms durante 10 segundos consecutivos**, ante fallo del GET, disco bajo 35 GiB, staging sobre 12 GiB o dump sobre 120s. Monitor aproximadamente cada segundo; sin benchmark ni carga sintética masiva.

[VERIFICADO] Ningún aborto del monitor se activó. **Sí hubo duplicación de latencia y aumento visible de carga**; no interpretar la ausencia de aborto como ausencia de impacto. La mediana de Traccar fue [CALCULADO] 4.09 veces la mediana previa. No se conservó una traza cruda completa ni la mayor racha de muestras altas, por lo que la continuidad exacta no es auditable retroactivamente a partir del manifiesto; éste conserva agregados.

## 4. CPU, I/O y latencia antes/durante/después

[VERIFICADO] /proc/stat, /proc/diskstats sda, statvfs y tiempos curl. Ventanas cortas de host completo, no atribución exclusiva al backup. Durante incluye preparación/conteos del snapshot y pipeline/hash, no solamente ejecución de pg_dump.

| Ventana | Muestras | CPU trabajo media % | Steal medio % | Iowait medio % | Lectura media MiB/s | Escritura media MiB/s | Disco ocupado medio % | Latencia mediana ms | Máxima ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Antes | 12 | 57.54 | 2.74 | 3.37 | 0.92 | 0.01 | 4.59 | 2.33 | 6.60 |
| Traccar: baseline + dump | 17 | 69.62 | 28.88 | 1.50 | 24.21 | 12.17 | 31.92 | 9.54 | 22.91 |
| Después de Traccar | 8 | 2.49 | 0.50 | 0.00 | 0.01 | 0.01 | 0.10 | 1.74 | 2.91 |
| Evolution: baseline + dump | 1 | 57.97 | 21.74 | 20.29 | 11.55 | 0.33 | 31.66 | 2.65 | 2.65 |
| Después de Evolution | 8 | 2.73 | 0.99 | 5.40 | 0.18 | 11.21 | 8.68 | 1.78 | 13.11 |

[CALCULADO] CPU trabajo = us + nice + sys + irq + softirq. El campo original cpuBusyPct del monitor equivale a 100 − idle − iowait e **incluye steal**; aquí se resta steal para no atribuir tiempo sustraído por el hipervisor al trabajo del guest. Son medias de muestras, no máximos de capacidad ni CPU por proceso.

Limitaciones:
- Evolution duró sólo 0.41 s: su única muestra abarca una ventana mayor que el dump; no certifica un perfil sostenido.
- La carga previa ya era alta y variable; no atribuir toda la CPU/I/O posterior al dump.
- El I/O del host puede continuar después por escrituras diferidas/otros servicios; no se midió latencia de disco por operación.
- Los GETs completaron sin errores en el monitor; no se probaron endpoints autenticados ni notificaciones.
- [PROPUESTA] Mantener para futuras ejecuciones la ventana original de baja actividad, y conservar series crudas/rachas del monitor si se aprueba una siguiente medición. **No se repitieron dumps ni se automatizó.**

## 5. Baseline del MISMO snapshot para futuro restore

[VERIFICADO] Cada dump importó con **--snapshot** el snapshot exportado por la sesión donde se hicieron estos conteos. Son dos snapshots independientes, uno por base; no hay atomicidad distribuida entre Traccar y Evolution.

### Traccar/CRM — snapshot `00000017-00037AB9-1`

| Tabla | Filas exactas |
|---|---:|
| tc_positions | 1,176,076 |
| tc_users | 4 |
| tc_devices | 3 |
| tc_events | 3,424 |
| tc_crm_clients | 1 |
| tc_crm_client_devices | 2 |
| tc_crm_messages | 1 |
| tc_crm_deals | 1 |
| tc_crm_tickets | 0 |
| tc_crm_reminders | 2 |
| tc_crm_invoices | 2 |
| databasechangelog | 36 |

Las siete tc_crm_* están cubiertas. [NO DETERMINADO] Validación específica de migrations 001/002 mediante restore/schema: pendiente; databasechangelog=36 no prueba por sí solo esas migraciones externas de CRM. No sustituir el baseline por los 1,171,500 registros de la auditoría histórica.

### Evolution — snapshot `00000006-0002824C-1`

Conteos de todas las 37 tablas de usuario encontradas, sin contenidos de mensajes, teléfonos o claves:

| Tabla | Filas exactas |
|---|---:|
| Chat | 0 |
| Chatwoot | 0 |
| Contact | 0 |
| Dify | 0 |
| DifySetting | 0 |
| Evoai | 0 |
| EvoaiSetting | 0 |
| EvolutionBot | 0 |
| EvolutionBotSetting | 0 |
| Flowise | 0 |
| FlowiseSetting | 0 |
| Instance | 1 |
| IntegrationSession | 0 |
| IsOnWhatsapp | 3 |
| Kafka | 0 |
| Label | 0 |
| Media | 0 |
| Message | 484 |
| MessageUpdate | 2,084 |
| N8n | 0 |
| N8nSetting | 0 |
| Nats | 0 |
| OpenaiBot | 0 |
| OpenaiCreds | 0 |
| OpenaiSetting | 0 |
| Proxy | 0 |
| Pusher | 0 |
| Rabbitmq | 0 |
| Session | 1 |
| Setting | 1 |
| Sqs | 0 |
| Template | 0 |
| Typebot | 0 |
| TypebotSetting | 0 |
| Webhook | 0 |
| Websocket | 0 |
| _prisma_migrations | 57 |

[NO DETERMINADO] Comparación con restore local, integridad referencial restaurada y RTO: Paso 3 no autorizado en esta entrega. No se descifró nada ni se solicitó la privada.

## 6. Instalación y comandos efectivamente ejecutados

[VERIFICADO] age/age-keygen no estaban disponibles en servidor; se instalaron sólo sus binarios oficiales **v1.3.2 linux/arm64** en /usr/local/bin, sin reemplazar archivos existentes. Archivo oficial GitHub: age-v1.3.2-linux-arm64.tar.gz, SHA-256 verificado antes de instalar: `6b8dc4333c53a5a57c9e5834e3a48f92605d7154014cd07269ff3327db5d37f4`. No se actualizaron paquetes del sistema ni servicios. age-keygen sólo se ejecutó con --version.

Transporte: SSH con BatchMode=yes, StrictHostKeyChecking=yes, ClearAllForwardings=yes, ControlMaster=no y ControlPath=none, alias **vigilateh-oracle**. Consultas/controlador enviados por stdin a sudo -n python3; no script instalado ni programado en servidor.

Comandos / acciones:
- Identidad/hora/arquitectura, df -B1, uptime, disponibilidad de herramientas y versiones de pg_dump.
- Metadatos DB: current_database/current_user/pg_database_size; lista de nombres de tablas.
- curl GET seguro con --max-time 2, --output /dev/null y HTTP/time_total; muestreo /proc/stat, diskstats y statvfs.
- PostgreSQL: BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; pg_export_snapshot(); COUNT(*) por tabla; ROLLBACK al cerrar cada exportador.
- Traccar: **nice -n 19 ionice -c 3 sudo -n -u postgres /usr/pgsql-16/bin/pg_dump -Fc -Z 3 --lock-wait-timeout=5s --snapshot=<snapshot> -d 'dbname=traccar application_name=<tag único>'**.
- Evolution: **docker exec evolution-postgres nice -n 19 ionice -c 3 pg_dump -U evolution -Fc -Z 3 --lock-wait-timeout=5s --snapshot=<snapshot> -d 'dbname=evolution application_name=<tag único>'**.
- Ambos stdout conectados directamente al stdin de **nice -n 19 ionice -c 3 /usr/local/bin/age -r <recipient público>**, salida exclusivamente a ciphertext 0600.
- SHA-256 calculado y recalculado leyendo sólo ciphertext; cabecera age reconocida, sin descifrar.
- systemctl is-active traccar postgresql-16 nginx; docker ps filtrado; pg_stat_activity sólo COUNT de los tags propios: 0 y 0.

[VERIFICADO] Se creó un controlador auxiliar **local**, fuera del repo, en C:\Users\Miguel\Documents\Codex\2026-09-12\hol\backup-step1-control.py; contiene el recipient público, no claves privadas. Sintaxis validada en remoto sin ejecutarlo antes del job. No cron/timer/servicio creado. No debe reejecutarse automáticamente.

## 7. Estado, pendientes y parada

| Paso/fase | Estado |
|---|---|
| B Paso 1 | COMPLETO: dos exports cifrados; medición con impacto de latencia documentado |
| B Paso 2 | NO INICIADO: falta pull y verificación SHA origen/destino; tampoco copia cifrada de gastos/configs |
| B Paso 3 | NO INICIADO: no descifrado/listado/restore; RTO NO DETERMINADO |
| C / limpieza / OCI | NO INICIADO; prohibido continuar sin nueva autorización |
| Automatización/snapshots | NO INICIADA |

**Únicas escrituras remotas autorizadas:** instalación de binarios age y staging con dos ciphertext + metadatos. No se cambiaron datos de aplicación, configuración, prioridades de procesos de servicios, servicios, cron, reglas de red ni OCI. No se tocaron segunda instancia, WireGuard, n8n-gastos ni Ollama. No mensajes WhatsApp, comandos GPS, migraciones, snapshots, borrados, transferencias, restore, commit, push o fetch.

**PARADA FINAL SOLICITADA.** Conservar artefactos y no iniciar Paso 2. Siguiente acción requiere instrucción de Miguel.

