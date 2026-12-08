# Auditoría READ-ONLY — Infraestructura y capacidad VigilaTeh

Actualización 04/10/2026: sección 23 incorpora Oracle Console; las incertidumbres comerciales anteriores corresponden al snapshot SSH inicial.

Fecha local: 03/10/2026, noche, America/Mexico_City. Mediciones SSH: 04/10/2026 aproximadamente 04:17–04:32 UTC. Responsable operativo: Miguel.

Repositorio: C:\Users\Miguel\vigilateh-web\traccar-web; rama vigilateh-custom; HEAD 21206f0c2be624c3f71a2a8edbddbb2aeb723a3e. El repo es evidencia local; no demuestra cuál frontend/workflow está desplegado.

## Convenciones, fuentes y alcance

- [VERIFICADO]: observación directa del servidor, catálogo/consultas PostgreSQL o archivos locales; se indica origen.
- [CALCULADO]: aritmética reproducible sobre medidas o supuestos declarados.
- [ESTIMADO]: proyección técnica, no rendimiento medido.
- [SUPUESTO]: condición del modelo, no característica verificada.
- [NO DETERMINADO]: falta evidencia; no equivale a ausencia.

SSH autorizado explícitamente por Miguel exclusivamente READ-ONLY. No se cambiaron servicios, DB, cron, configuración, paquetes, credenciales ni producción. No hubo benchmarks, mensajes WhatsApp, comandos GPS, migraciones, commits ni push. Las únicas escrituras locales son este informe y el anexo de HANDOFF.md solicitado.

Fuentes de evidencia: IMDSv2 Oracle (campos seleccionados); uname/lscpu/nproc/free/df/lsblk/vmstat; systemctl/ps sin argumentos sensibles; Docker ps/stats/inspect filtrado/system df; tamaños de archivos; PostgreSQL con BEGIN READ ONLY, statement_timeout 3–5s, lock_timeout 1s. Se evitó leer teléfonos, coordenadas, mensajes o secretos. Una consulta de agregación con JOIN agotó 3s y se canceló; no se repitió ni elevó el timeout. Los contadores reflejan snapshots cercanos, no una captura atómica de todos los servicios.

Fuentes primarias externas se enlazan junto a cada conclusión documental. Las rutas de servidor citadas son distintas de las rutas del repo.

## 1. Resumen ejecutivo

- [VERIFICADO] Oracle VM.Standard.A1.Flex ARM, 1 OCPU/1 CPU visible, 6 GB asignados, disco visible 180 GiB. Todo comparte una única máquina.
- [VERIFICADO] Root tiene 136.26 GiB disponibles. La base Traccar mide 345.75 MiB y el directorio PostgreSQL completo 902.82 MiB.
- [VERIFICADO] Hay 3 dispositivos registrados, 2 con posiciones en últimas 24h y 7d, y 1,171,500 posiciones históricas. Esto NO demuestra dos vehículos físicos activos: la identidad/uso real de esos emisores no se inspeccionó.
- [VERIFICADO] La utilización instantánea es baja; CPU mayormente ociosa, sin intercambio swap ni espera I/O en la muestra. No demuestra capacidad máxima ni comportamiento en horario pico.
- [VERIFICADO] database.cleanup.positions=120 existe en XML, pero no en Keys.class del JAR instalado 6.15.3. No hay evidencia de eliminación automática efectiva de posiciones.
- [VERIFICADO] IDs de posiciones son integer, secuencia máxima 2,147,483,647. Borrar historial no reinicia la secuencia.
- [NO DETERMINADO] Backup recuperable PostgreSQL, copia externa, restauración probada, facturación/free tier y capacidad máxima de ingestión.
- [ESTIMADO] Modelo conservador de plataforma: 850 bytes por posición de diseño, incluyendo índices, eventos supuestos y margen. 100 GPS: 14.69 GB/30d; 1,000: 146.88 GB/30d; 10,000: 1,468.80 GB/30d.
- [CALCULADO] Reservando 35 GiB adicionales, 100 GPS tendrían unos 222 días de espacio adicional; 500, 44 días; 1,000, 22 días. No son garantías de CPU/IOPS ni retención existente.
- [ESTIMADO] Prioridad comercial: backup externo/restore, retención real y límites de consulta antes de vender capacidad garantizada.

## 2. Infraestructura Oracle

[VERIFICADO] IMDSv2 devuelve shape VM.Standard.A1.Flex, architecture ARM/aarch64, Neoverse-N1, ocpus=1.0, memoryInGBs=6.0, networkingBandwidthInGbps=1.0, maxVnicAttachments=2. Región mx-queretaro-1, AD MX-QUERETARO-1-AD-1, fault domain FAULT-DOMAIN-1. Se omiten prefijo de tenancy, OCIDs e IPs.

[VERIFICADO] Linux: Oracle Linux Server 9.8; kernel 6.12.0-204.92.4.4.3.el9uek.aarch64; 1 socket/core/hilo visible. Uptime observado 32 días 10h25m.

[VERIFICADO] Un disco sda visible: 193,273,528,320 bytes = 180 GiB. LVM divide root y /var/oled; no hay otro disco visible. Esto no prueba ausencia de recursos adicionales en la cuenta ni la clase/performance/VPU del volumen.

| Filesystem | Total GiB | Usado GiB | Libre GiB | Uso |
|---|---:|---:|---:|---:|
| root XFS, /dev/mapper/ocivolume-root | 162.84 | 26.58 | 136.26 | 17% |
| /var/oled XFS | 14.94 | 0.32 | 14.62 | 3% |
| /boot XFS | 1.94 | 0.40 | 1.54 | 21% |
| /boot/efi VFAT | 0.097 | 0.008 | 0.090 | 8% |

[CALCULADO] GiB=2^30 bytes. GB en proyecciones=10^9 bytes. No se suma espacio de /var/oled a root ni tmpfs como si fuera almacenamiento disponible PostgreSQL.

[NO DETERMINADO] Always Free, suscripción, cargo mensual, backups OCI, límites/quota de cuenta, otras instancias/volúmenes/buckets/LB, VPU/IOPS del boot volume y SLA. IMDS prueba identidad/capacidad asignada, no facturación. [Documentación Oracle IMDS](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/gettingmetadata.htm).

## 3. Recursos actuales y servicios

[VERIFICADO] free -b: RAM total 5,916,733,440 bytes (5.51 GiB), usada 2,022,514,688 (1.88 GiB), disponible 3,894,218,752 (3.63 GiB), cache/buffers 2,089,332,736. Swap 4 GiB; usados 670,695,424 bytes, aproximadamente 639.6 MiB.

[VERIFICADO] Load 0.00/0.00/0.00 en snapshot. vmstat: siguientes cuatro intervalos, idle 97–98%, us 0–2%, sy 1–2%, wa 0, steal 0–1%, si/so 0. La primera fila es promedio desde boot, no muestra instantánea.

[VERIFICADO] Muestra pasiva /proc/diskstats de sda durante 2s: 0 lecturas/escrituras y 0ms I/O. No es benchmark ni límite de IOPS. track_io_timing=off PostgreSQL: tiempos cero no demuestran I/O inexistente. No se instalaron iostat/sar/pidstat.

| Servicio | Ejecución verificada | Memoria aproximada | CPU muestra | Reinicio/health |
|---|---|---:|---:|---|
| Traccar 6.15.3 | Java systemd traccar | RSS 474 MiB; cgroup 451 MiB | ~0% | Restart=on-failure |
| PostgreSQL 16.15 | systemd postgresql-16 host | no RSS agregado fiable | no carga sostenida medida | activo; política restart no revisada |
| CRM | vigilateh-whatsapp-crm-api-1 | 21.92 MiB Docker stats | 0% | unless-stopped; sin HEALTHCHECK |
| Evolution 2.3.7 | evolution-api Docker | 99.46 MiB | 0% | unless-stopped; sin HEALTHCHECK |
| n8n 2.39.8 | n8n Docker; tag latest | 310.5 MiB | 0.09% | unless-stopped; sin HEALTHCHECK |
| PostgreSQL Evolution | evolution-postgres, postgres:15-alpine | 19.5 MiB | 0% | unless-stopped; sin HEALTHCHECK |
| Nginx | systemd nginx | no medición aislada conservada | no determinado | activo |
| Docker/containerd | systemd/procesos host | dockerd RSS ~70.7 MiB | ~0% | activo |
| PCP/OCI agentes/fluentd | procesos host | presentes | no capacidad cuantificada | timers PCP/OCI activos |

[VERIFICADO] Otros procesos Node RSS 288,572/135,128/102,360/31,644 KiB; su atribución exacta no se verificó. No sumarlos nuevamente a Docker stats. PostgreSQL comparte memoria entre procesos: sumar RSS duplica páginas compartidas.

[VERIFICADO] No Xmx/Xms explícitos en argv del Java activo. Heap máximo real, GC pauses y CPU pico: [NO DETERMINADO]. No hubo attach a la JVM activa; javap leyó el JAR desde disco.

[VERIFICADO] Docker sin límites CPU/RAM en CRM/Evolution/n8n; todos compiten por 1 CPU. Imágenes 5.276 GB, containers 104.9 MB, build cache 207.5 MB. No se hizo prune. Cero Docker local volumes NO significa cero persistencia: usa bind mounts.

[VERIFICADO] Persistencia: PostgreSQL host /var/lib/pgsql/16/data; n8n /opt/vigilateh-whatsapp/n8n-data (51,372,032 bytes); Evolution DB /opt/vigilateh-whatsapp/postgres-data (67,887,104 bytes); sesiones /opt/vigilateh-whatsapp/evolution-instances (3,551,232 bytes). Logs Traccar /opt/traccar/logs (14,180,352 bytes).

## 4. PostgreSQL

[VERIFICADO] PostgreSQL 16.15 ARM instalado en host, servicio postgresql-16. Base traccar=362,544,151 bytes; PGDATA=946,679,808 bytes; pg_wal=301,993,984 bytes, incluido en PGDATA. WAL no se vuelve a sumar como otra base. Evolution utiliza otra instancia PostgreSQL Docker.

| Configuración | Valor verificado |
|---|---|
| shared_buffers | 128 MiB |
| effective_cache_size | 4 GiB; estimación del planner, no reserva RAM |
| work_mem | 4 MiB por operación, no por servidor |
| maintenance_work_mem | 64 MiB |
| max_connections | 100 |
| autovacuum | on |
| checkpoint_timeout | 300s |
| max_wal_size / min_wal_size | 1,024 / 80 MiB |
| effective_io_concurrency | 1 |
| archive_mode | off |
| wal_level | replica; no prueba que exista réplica |
| logging_collector | on |
| log_rotation_age/size | 1,440 min / 0 |
| log_truncate_on_rotation | on |

[VERIFICADO] pg_stat_activity: 20 idle/client, 1 active (auditor), 5 activity/background en la muestra. No son 20 usuarios navegando. Deadlocks=0; temp_bytes acumulado=3,514,368; stats_reset NULL, ventana de contadores no delimitada.

### Tablas relevantes: bytes físicos observados

[VERIFICADO] Heap/TOAST/auxiliares e índices medidos por funciones de catálogo, no tamaño teórico. Filas salvo posiciones/eventos/dispositivos/usuarios son n_live_tup [ESTIMADO], no COUNT exacto.

| Tabla | Filas | Heap/TOAST bytes | Índices bytes | Total bytes |
|---|---:|---:|---:|---:|
| tc_positions | 1,171,500 exactas | 275,668,992 | 75,546,624 | 351,215,616 |
| tc_events | 3,008 exactos | 286,720 | 245,760 | 532,480 |
| tc_actions | ~2,628 | 524,288 | 163,840 | 688,128 |
| tc_users | 4 exactos | 16,384 | 65,536 | 81,920 |
| tc_devices | 3 exactos | 16,384 | 49,152 | 65,536 |
| tc_statistics | ~23 | 16,384 | 16,384 | 32,768 |
| tc_notifications | ~8 | 16,384 | 16,384 | 32,768 |
| tc_commands_queue | ~0 | 16,384 | 32,768 | 49,152 |
| tc_crm_clients | ~1 | 16,384 | 49,152 | 65,536 |
| tc_crm_messages | ~1 | 16,384 | 49,152 | 65,536 |
| tc_crm_tickets | ~0 | 16,384 | 16,384 | 32,768 |
| tc_crm_invoices | ~2 | 16,384 | 16,384 | 32,768 |
| tc_crm_reminders | ~2 | 16,384 | 16,384 | 32,768 |
| tc_crm_deals | ~1 | 16,384 | 16,384 | 32,768 |
| tc_crm_client_devices | ~2 | 8,192 | 16,384 | 24,576 |
| tc_attributes / tc_commands | ~0 cada una | 8,192 | 8,192 | 16,384 cada una |
| databasechangelog | ~36 | 73,728 | 0 | 73,728 |
| databasechangeloglock | ~1 | 40,960 | 16,384 | 57,344 |

[VERIFICADO] 58 tablas de usuario en catálogo. Otros totales: tc_drivers 65,536; tc_geofences/tc_servers/tc_keystore 32,768 cada una; tc_user_device 24,576; grupos/calendarios/órdenes/mantenimientos/reportes 16,384 cada una; muchas tablas de permisos vacías ocupan 0–8,192 bytes. Posiciones dominan el tamaño; no hay otra tabla multi-MB de usuario en esta base.

[VERIFICADO] Índices posiciones: PK(id) y position_deviceid_fixtime(deviceid,fixtime). Eventos: PK(id) y event_deviceid_servertime(deviceid,eventtime). El nombre del segundo no cambia su columna real eventtime. No se encontró índice global fixtime/eventtime sin deviceid.

[VERIFICADO] attributes y network de posiciones son VARCHAR, no JSONB. pg_table_size incluye espacio TOAST/auxiliares; heap TOAST de posiciones observado 0 bytes. No asumir inexistencia futura de TOAST con atributos más grandes. [Funciones oficiales PostgreSQL 16](https://www.postgresql.org/docs/16/functions-admin.html).

### Calidad e historial

[VERIFICADO] 254 deviceid distintos aparecen en posiciones históricas, contra 3 registrados. Dispositivos actuales IDs 1/262/263: 18,388/170/15,183 posiciones en aquel snapshot. [CALCULADO] Diferencia=1,137,759 posiciones de IDs no registrados, 97.12% del histórico. Puede proceder de pruebas/migraciones/eliminaciones: origen [NO DETERMINADO]. No se limpió.

[VERIFICADO] fixTime mínimo literal=1980-01-06; hay 4 filas con fixTime anterior a 2000 en IDs 262/263. No interpretar eso como 46 años de historial operativo. Primera posición válida comprobada del dispositivo 1: 2026-08-31 10:12:21; recibida desde 2026-09-02 17:44:31.985. Último fixTime observado global=2026-10-04 00:52:12. Último serverTime del ID263=2026-10-04 04:19:30.571, con fixTime máximo anterior: revisar reloj/timezone del emisor.

[CALCULADO] Cobertura válida comprobada del ID1 aproximadamente 33.6 días entre extremos; no son 33.6 días continuos 24/7. Mínimo válido global exacto/contador global reciente con JOIN no completados: timeout de seguridad. No aumentar carga para obtenerlos.

## 5. Operación real actual: NO extrapolar capacidad

[SUPUESTO, información Miguel] Un vehículo físico real, uso aproximado máximo 2h/día. [VERIFICADO] BD tiene dos deviceid reportando recientemente. Diferenciar emisores, GPS de prueba y vehículo físico requiere Miguel; no se leyeron nombres ni identificadores personales.

[VERIFICADO] Ventanas móviles medidas sobre fixTime de dispositivos registrados, a la hora de auditoría. [SUPUESTO] Los campos timestamp sin zona se interpretan como UTC para las consultas; relojes y zonas de los emisores no se verificaron. Las tablas diarias siguen esa interpretación, no prueban la hora física del GPS:

| Ventana | Posiciones | Eventos globales | Posiciones/día promedio |
|---|---:|---:|---:|
| 7 días | 7,484 | 746 | 1,069.14 |
| 14 días | 14,203 | 1,347 | 1,014.50 |
| 30 días | 32,855 | 2,686 | 1,095.17 |

[VERIFICADO] Activos (al menos una posición, no estado online): 2 en 24h, 2 en 7d. Otro dispositivo reportó al inicio de la ventana de 30d.

| ID anónimo | Mediana intervalo positivo | Media todos los intervalos | Media intervalos 0<gap<=120s | Horas con datos/30d | pos/hora con datos | Pico pos/hora |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 20s | 147.31s | 18.01s | 239 | 73.24 | 207 |
| 263 | 10s | 143.92s | 11.72s | 190 | 79.91 | 256 |
| 262 | 260s | 263.51s | 59s | 4 | 42 | 140 |

[SUPUESTO] gap<=120s define muestra de reportes cercanos; no es prueba de ignición encendida. Horas con datos incluyen horas parciales; pos/hora NO es tasa del vehículo conduciendo. Pausas >120s: 210/303/7 respectivamente. Actividad en movimiento/tiempo activo exacto: [NO DETERMINADO]. No se excluyeron duplicados ni todos los errores de reloj.

[CALCULADO/ESTIMADO] Si repitiera 32,855 filas/30d, posiciones+índices serían 9.85 MB/mes al promedio histórico físico, o 19.71 MB al modelo 600 B. Plataforma 850 B: 27.93 MB/mes. No es incremento real de disco medido durante 30 días: faltan series de tamaños y WAL/logs. Este tráfico ligero NO dimensiona flota 24/7.

### Distribución diaria observada

[VERIFICADO] Consulta de 30 días móviles; primer/último día parciales. Sin filas el 27/09 se representa cero. Es un snapshot anterior al agregado de ventanas: una fila de diferencia es esperable por ingestión/avance de cutoff. Eventos se cuentan globalmente; posiciones sólo IDs registrados. No demuestra que WhatsApp se entregó.

| Día UTC 2026 | Posiciones de dispositivos registrados | Eventos |
|---|---:|---:|
| 2026-09-04 | 195 | 16 |
| 2026-09-05 | 1,044 | 45 |
| 2026-09-06 | 908 | 41 |
| 2026-09-07 | 482 | 43 |
| 2026-09-08 | 671 | 53 |
| 2026-09-09 | 1,604 | 141 |
| 2026-09-10 | 1,202 | 75 |
| 2026-09-11 | 863 | 60 |
| 2026-09-12 | 1,656 | 88 |
| 2026-09-13 | 1,310 | 87 |
| 2026-09-14 | 1,350 | 128 |
| 2026-09-15 | 977 | 78 |
| 2026-09-16 | 1,247 | 91 |
| 2026-09-17 | 1,376 | 123 |
| 2026-09-18 | 694 | 72 |
| 2026-09-19 | 2,774 | 186 |
| 2026-09-20 | 1,103 | 70 |
| 2026-09-21 | 709 | 48 |
| 2026-09-22 | 822 | 61 |
| 2026-09-23 | 1,115 | 109 |
| 2026-09-24 | 2,082 | 203 |
| 2026-09-25 | 926 | 81 |
| 2026-09-26 | 261 | 41 |
| 2026-09-27 | 0 | 0 |
| 2026-09-28 | 741 | 100 |
| 2026-09-29 | 1,300 | 143 |
| 2026-09-30 | 1,161 | 133 |
| 2026-10-01 | 1,392 | 129 |
| 2026-10-02 | 1,147 | 96 |
| 2026-10-03 | 1,402 | 130 |
| 2026-10-04 | 340 | 15 |

## 6. Modelo GPS 24/7

[SUPUESTO] Cada GPS emite 1 posición cada 15s, todos los días, todos los equipos. No deduplicación, ahorro estacionado, compresión, pérdida de paquetes ni retención en estas sumas.

[CALCULADO] 60/15=4/min; 3,600/15=240/h; 86,400/15=5,760/d; ×7=40,320/semana; ×30=172,800/mes; ×365=2,102,400/año. Años de 365 días; mes de 30, no mes calendario promedio.

| GPS | pos/s | pos/min | pos/h | pos/día | pos/7 días | pos/30 días | pos/365 días |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 0.07 | 4 | 240 | 5,760 | 40,320 | 172,800 | 2,102,400 |
| 10 | 0.67 | 40 | 2,400 | 57,600 | 403,200 | 1,728,000 | 21,024,000 |
| 25 | 1.67 | 100 | 6,000 | 144,000 | 1,008,000 | 4,320,000 | 52,560,000 |
| 50 | 3.33 | 200 | 12,000 | 288,000 | 2,016,000 | 8,640,000 | 105,120,000 |
| 100 | 6.67 | 400 | 24,000 | 576,000 | 4,032,000 | 17,280,000 | 210,240,000 |
| 250 | 16.67 | 1,000 | 60,000 | 1,440,000 | 10,080,000 | 43,200,000 | 525,600,000 |
| 500 | 33.33 | 2,000 | 120,000 | 2,880,000 | 20,160,000 | 86,400,000 | 1,051,200,000 |
| 1,000 | 66.67 | 4,000 | 240,000 | 5,760,000 | 40,320,000 | 172,800,000 | 2,102,400,000 |
| 2,500 | 166.67 | 10,000 | 600,000 | 14,400,000 | 100,800,000 | 432,000,000 | 5,256,000,000 |
| 5,000 | 333.33 | 20,000 | 1,200,000 | 28,800,000 | 201,600,000 | 864,000,000 | 10,512,000,000 |
| 10,000 | 666.67 | 40,000 | 2,400,000 | 57,600,000 | 403,200,000 | 1,728,000,000 | 21,024,000,000 |

[CALCULADO] Ingestión media N/15 posiciones/s. [SUPUESTO] Si todos sincronizan en un segundo, la ráfaga puede ser N posiciones/s durante ese segundo, 15 veces la media, sin cambiar el total diario. Reenvío tras corte puede acumular posiciones históricas extra temporalmente. Ráfagas reales, conexiones TCP/UDP abiertas y bytes por protocolo: [NO DETERMINADO]; no cada posición es una nueva conexión.

## 7. Almacenamiento por posición: metodología A/B/C

[VERIFICADO/CALCULADO] Denominador exacto 1,171,500 filas:
A histórico sin índices = 275,668,992 / filas = **235.31 B/fila**; incluye heap, auxiliares, TOAST asignado y espacios de página.
B histórico con índices = 351,215,616 / filas = **299.80 B/fila**.
Índices amortizados = 64.49 B/fila (21.51% del total posiciones).

[VERIFICADO] pg_column_size sobre últimas 1,000 filas por PK: promedio **421.92 B**, min 322, max 533. Muestra de hasta 500 últimas por dispositivo actual: 405.82 B, min 250, max 533. pg_column_size NO incluye índices ni páginas/espacio libre físico. Muestras no son selección aleatoria ni garantía de equipos futuros.

[ESTIMADO] La mayoría histórica corresponde a dispositivos ya eliminados; usar sólo 299.80 B subdimensionaría respecto de las filas actuales. Modelo B de planificación:
(421.92 + 4 B de line pointer) / 0.85 ocupación supuesta + 64.49 B índice histórico ≈ 565.57 B; redondeado conservador a **600 B posición+índices**. Ocupación 85% es [SUPUESTO], no bloat/fillfactor medido.

[CALCULADO/ESTIMADO] C posiciones=600×1.30=**780 B**. Eventos físicos actuales=532,480/3,008=177.02 B/evento, poco estable por tabla pequeña.
[SUPUESTO] 1 evento/10 posiciones, 200 B/evento incluido índice (observado aproximadamente 8.2 eventos/100 posiciones en últimos 30d, pero no relación causal/futura fija). Base plataforma=600+0.1×200=620 B; ×1.30=806 B; redondeo a **850 B/posición de diseño** incluye margen variable adicional para plataforma. CRM/mensajes/logs tienen crecimiento independiente: no están rigurosamente ligados a posiciones.

[ESTIMADO] 850 B es presupuesto de crecimiento permanente, NO bytes de red/JSON, NO costo exacto, NO WAL acumulado de por vida. Atributos extensos, mayor churn de índices, mensajes masivos, bloat, réplicas y copias de backups cambian el presupuesto. Reserva fija adicional separada en sección 9.

## 8. Proyección almacenamiento: sin eliminación

[ESTIMADO] Tablas en GB decimales; total variable plataforma=filas×850 B, incluye supuestos anteriores. Retención efectiva no se presume. 3/5 años son acumulación sin borrado; incompatibles con futura política de 120d si se aplica.

| GPS | Día GB | Semana GB | Mes GB | Año GB | 3 años GB | 5 años GB |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 0.0049 | 0.0343 | 0.15 | 1.79 | 5.36 | 8.94 |
| 10 | 0.0490 | 0.3427 | 1.47 | 17.87 | 53.61 | 89.35 |
| 25 | 0.1224 | 0.8568 | 3.67 | 44.68 | 134.03 | 223.38 |
| 50 | 0.2448 | 1.7136 | 7.34 | 89.35 | 268.06 | 446.76 |
| 100 | 0.4896 | 3.4272 | 14.69 | 178.7 | 536.11 | 893.52 |
| 250 | 1.2240 | 8.5680 | 36.72 | 446.76 | 1,340.28 | 2,233.8 |
| 500 | 2.4480 | 17.1360 | 73.44 | 893.52 | 2,680.56 | 4,467.6 |
| 1,000 | 4.8960 | 34.2720 | 146.88 | 1,787.04 | 5,361.12 | 8,935.2 |
| 2,500 | 12.2400 | 85.6800 | 367.2 | 4,467.6 | 13,402.8 | 22,338 |
| 5,000 | 24.4800 | 171.3600 | 734.4 | 8,935.2 | 26,805.6 | 44,676 |
| 10,000 | 48.9600 | 342.7200 | 1,468.8 | 17,870.4 | 53,611.2 | 89,352 |

### Separación posiciones y plataforma / tabla comercial

[CALCULADO sobre modelo ESTIMADO] Posiciones e índices=600 B; total plataforma=850 B; diferencia incorpora eventos/margen. Conteos día/mes/año están en sección 6. Estado de infraestructura está en sección 12 y NO se infiere sólo del disco.

| GPS | Posiciones + índices GB/30d | Plataforma GB/30d | Posiciones + índices GB/año | Plataforma GB/año | Historial teórico adicional, días |
|---:|---:|---:|---:|---:|---:|
| 1 | 0.1 | 0.15 | 1.26 | 1.79 | 22,206.76 |
| 10 | 1.04 | 1.47 | 12.61 | 17.87 | 2,220.68 |
| 25 | 2.59 | 3.67 | 31.54 | 44.68 | 888.27 |
| 50 | 5.18 | 7.34 | 63.07 | 89.35 | 444.14 |
| 100 | 10.37 | 14.69 | 126.14 | 178.7 | 222.07 |
| 250 | 25.92 | 36.72 | 315.36 | 446.76 | 88.83 |
| 500 | 51.84 | 73.44 | 630.72 | 893.52 | 44.41 |
| 1,000 | 103.68 | 146.88 | 1,261.44 | 1,787.04 | 22.21 |
| 2,500 | 259.2 | 367.2 | 3,153.6 | 4,467.6 | 8.88 |
| 5,000 | 518.4 | 734.4 | 6,307.2 | 8,935.2 | 4.44 |
| 10,000 | 1,036.8 | 1,468.8 | 12,614.4 | 17,870.4 | 2.22 |

[CALCULADO] Para otros horizontes, posiciones puras=filas×600; conservadoras=filas×780; plataforma=filas×850. Los GB por año no son costos ni el volumen a comprar: se necesita retención acordada y espacio transitorio.

## 9. Retención y espacio operacional

[VERIFICADO] /opt/traccar/conf/traccar.xml:59 contiene database.cleanup.positions=120; lectura del Keys.class en JAR 6.15.3 confirma clave ausente. [ESTIMADO, evidencia fuerte] Esa línea NO constituye retención implementada. No se encontró job relacionado con limpieza Traccar en las ubicaciones cron revisadas. No se ejecutó limpieza ni se tomó el XML como garantía.

La guía oficial describe limpieza externa y su ejemplo es MySQL, NO un comando aprobado para nuestra PostgreSQL. [Traccar Clear History](https://www.traccar.org/clear-history/). No copiar sus DELETE a producción durante esta auditoría.

| Datos | Estado comprobado / no determinado |
|---|---|
| Posiciones/eventos | sin eliminación automática efectiva comprobada; XML no reconocido |
| Estadísticas/CRM | ninguna política localizada en sidecar/repositorio; servidor externo no determinado |
| Logs Traccar | archivos diarios 11/09–04/10; ~14.18 MB; purga no comprobada |
| Nginx | logrotate daily, rotate 10, compress |
| Host general | logrotate weekly, rotate 4; no cubre automáticamente todos los logs |
| PostgreSQL logs | logging_collector on; rotación diaria y truncado; retención total no confirmada |
| Docker CRM/n8n/Evolution | json-file, Config vacío en inspect; límite max-size/max-file no configurado en esos containers |
| n8n ejecuciones | código instalado pruneData=true, maxAge=336h, maxCount=10,000; env inspeccionado sin overrides; cumplimiento en DB no consultado |
| Evolution | guarda instancia/mensajes nuevos/updates; no históricos/contactos/chats/labels; política de borrado no comprobada |
| WhatsApp | timer de usuario no elimina mensajes ni asegura entrega; cron export local cada15min; activación real del workflow no auditada aquí |

[VERIFICADO] Defaults n8n 2.39.8 leídos de executions.config.js del container. Esto prueba configuración base, no que todos los datos sean elegibles y ya se hayan borrado. [Documentación de pruning](https://docs.n8n.io/hosting/scaling/execution-data/).

[SUPUESTO] Reserva incremental **35 GiB** del libre root: 10 sistema/imágenes/updates; 8 WAL/temporales/crecimiento operativo PG; 7 logs/n8n/Evolution/CRM; 10 staging/backup transitorio. Lo ya ocupado NO se resta otra vez. 35 GiB no garantiza poder guardar un dump completo cuando la base crezca: backups deben salir fuera y los temporales grandes requieren otra revisión.

[CALCULADO] Presupuesto adicional=146,305,236,992−35×2^30=**108,724,273,152 B**, 101.26 GiB/108.72 GB. Historial incremental=presupuesto/(N×5,760×850), tabla sección 8. Espacio de /var/oled no incluido.

[CALCULADO] 120d requieren **0.58752 GB/GPS** variable. Disco permite ~185 GPS con 120d bajo este presupuesto; 186 ya exceden. No es capacidad CPU/IOPS ni una recomendación de ventas. 100 GPS: 58.75 GB/120d; 250:146.88;500:293.76;1,000:587.52;2,500:1,468.80;5,000:2,937.60;10,000:5,875.20.

[ESTIMADO] Alertar antes de agotar margen, no usar 100% de disco. Duraciones de miles de días con pocos equipos son máximos aritméticos, no promesa de varios años sin otros crecimientos.

## 10. Ingestión, CPU/JVM/PostgreSQL/red

[VERIFICADO] 1 CPU compartida, base pequeña actualmente, índices por device/time útiles, autovacuum activo, 100 conexiones PG, procesos sin límites Docker en tres servicios. Carga presente demasiado baja para estimar throughput máximo.

[ESTIMADO] Cada posición puede implicar decode, persistencia, update de dispositivo/última posición, evaluación de eventos y notificación WebSocket. No equivale a exactamente una escritura física ni una conexión PG. WAL/checkpoints/índices y cambios de estado importan; caché puede ocultar latencia de disco.

[NO DETERMINADO] Pos/s máximas estables, p95/p99 de ingestión/commit, cola, packet loss, IOPS provisionadas, backlog GPS y heap/GC. Ancho asignado 1 Gbps NO garantiza rendimiento útil ni convierte filas DB en bytes de protocolo.

[ESTIMADO] Riesgo CPU compartida primero con dashboard/reportes/n8n; I/O puede pasar primero con volumen grande y checkpoints. No hay evidencia para decidir cuál gana en carga sostenida. Swap usado históricamente no demuestra presión actual.

[SUPUESTO, prueba futura] En staging equivalente, datasets representativos y escalones de 1/10/25/50/100/250+ equipos 24/7, ráfagas hasta15×, reportes y usuarios simultáneos. Medir pérdidas, latencias p95/p99, CPU, RAM/GC, WAL/IOPS, conexiones, cola y tiempo consulta; sostener ciclos completos de checkpoints/autovacuum. NO se ejecutó ni está autorizada contra producción.

## 11. Replay, reportes y usuarios

[VERIFICADO LOCAL] [ReplayPage.jsx:82](C:/Users/Miguel/vigilateh-web/traccar-web/src/other/ReplayPage.jsx:82) pide posiciones/eventos en paralelo, luego response.json() completo, dibuja todos los puntos; ventana UI 120d en línea138. [ReplayTimeline.jsx:31](C:/Users/Miguel/vigilateh-web/traccar-web/src/other/replay/ReplayTimeline.jsx:31) recorre puntos y en líneas58–72 busca punto más cercano por reduce para cada evento de ignición: O(P×E) para esa parte.

[VERIFICADO SERVIDOR] JAR 6.15.3, javap Keys confirma report.maxPositions default **50,000** y database.streamFetchSize **1,000**; sin overrides de estas claves en XML revisado. [VERIFICADO DOCUMENTAL] PositionResource usa stream y REPORT_MAX_POSITIONS para historial; el backend no debe describirse como si siempre cargara entero sin cursor. [PositionResource 6.15.3](https://raw.githubusercontent.com/traccar/traccar/v6.15.3/src/main/java/org/traccar/api/resource/PositionResource.java).

[NO DETERMINADO] Respuesta efectiva al exceder límite, personalizaciones backend, override por otro mecanismo y payload exacto: no se hicieron queries largas autenticadas a producción. El default de 50,000 es hallazgo real del artefacto, no prueba end-to-end de cómo lo presenta la UI.

| Replay de una unidad 24/7 | Puntos potenciales | JSON si 0.5–1.5 kB/punto, supuesto | Default 50k |
|---|---:|---:|---|
| 1d | 5,760 | 2.88–8.64 MB | por debajo |
| 7d | 40,320 | 20.16–60.48 MB | por debajo |
| 30d | 172,800 | 86.40–259.20 MB | supera |
| 120d | 691,200 | 345.60–1,036.80 MB | supera |

[SUPUESTO] Tamaño JSON descomprimido, no medido, no pg_column_size ni tamaño transferido gzip. Memoria JS/GeoJSON/MapLibre puede ser varias copias; factor exacto no determinado.
[CALCULADO] 50,000/5,760≈8.68 días. 120d en UI no garantiza descarga completa 120d a tasa objetivo. Un dispositivo ya puede generar esta carga; N dispositivos o U usuarios simultáneos multiplican demanda cuando efectivamente consultan, no siempre.

[ESTIMADO] Mantener 120d sólo como rango de historial con API por ventanas/paginación/downsampling + indicación de truncado y export asíncrono. Mientras tanto recomendar ventana corta 1–7d para modelo24/7, sin cambiar código ni elevar/bajar límites en esta auditoría.

[VERIFICADO LOCAL] [WeeklyChart.jsx:52](C:/Users/Miguel/vigilateh-web/traccar-web/src/dashboard/components/WeeklyChart.jsx:52) consulta /api/reports/trips por dispositivo, máximo5 workers por navegador. No límite global compartido; más dispositivos aumentan total requests y usuarios aumentan concurrencia. No convertir eventos×0.1km del fallback en distancia real.

| Usuarios con una pestaña Dashboard cada uno | Requests trips en vuelo, máximo lógico si >=5 dispositivos accesibles | Fanout live máximo teórico |
|---:|---:|---|
| 5 | 25 | 5×N/15 updates/s |
| 10 | 50 | 10×N/15 |
| 25 | 125 | 25×N/15 |
| 50 | 250 | 50×N/15 |
| 100 | 500 | 100×N/15 |
| 250 | 1,250 | 250×N/15 |

[SUPUESTO] Todos abren dashboard a la vez, ven todos los GPS y una pestaña; en realidad permisos, tabs, filtros, caché/event grouping cambian el resultado. 500/1,250 HTTP requests no significan 500/1,250 conexiones PostgreSQL: pools encolan. CRM Pool creado sin max explícito en [server.js:27](C:/Users/Miguel/vigilateh-web/traccar-web/deploy/crm-api/server.js:27), no se midió cola/runtime.

[ESTIMADO] Dashboard histórico, Replay y navegador pueden deteriorarse antes que ingestión básica. Mapa live también crece por marcadores y fanout. [NO DETERMINADO] Número seguro de usuarios concurrentes para 5/10/25/50/100/250: ninguno se certificó. Sesiones idle PG no equivalen a usuarios.

## 12. Matriz de capacidad: no inventar pruebas

[SUPUESTO] Objetivo de retención=120d y presupuesto108.72GB. Para disco/margen: HOLGADO <=25% presupuesto; ACEPTABLE <=50%; CERCA DEL LÍMITE <=100%; REQUIERE ESCALAR >100%. Son categorías de planificación de disco, no métricas de CPU.

ND = **NO DETERMINABLE SIN PRUEBA**. Todos los estados CPU/ingestión/RAM/PG/usuarios dependen del mix real. Replay largo requiere rediseño funcional aun con 10 GPS.

| GPS | Ingestión | CPU | RAM | PG throughput | Disco120d / crecimiento | Replay30/120d | Usuarios | Margen disco |
|---:|---|---|---|---|---|---|---|---|
| 10 | ND | ND | ND | ND | HOLGADO | REQUIERE ESCALAR funcionalmente | ND | HOLGADO |
| 50 | ND | ND | ND | ND | ACEPTABLE | REQUIERE ESCALAR funcionalmente | ND | ACEPTABLE |
| 100 | ND | ND | ND | ND | CERCA DEL LÍMITE | REQUIERE ESCALAR funcionalmente | ND | CERCA DEL LÍMITE |
| 250 | ND | ND | ND | ND | REQUIERE ESCALAR | REQUIERE ESCALAR | ND | REQUIERE ESCALAR |
| 500 | ND | ND | ND | ND | REQUIERE ESCALAR | REQUIERE ESCALAR | ND | REQUIERE ESCALAR |
| 1,000 | ND | ND | ND | ND | REQUIERE ESCALAR | REQUIERE ESCALAR | ND | REQUIERE ESCALAR |
| 2,500 | ND | ND | ND | ND | REQUIERE ESCALAR | REQUIERE ESCALAR | ND | REQUIERE ESCALAR |
| 5,000 | ND | ND | ND | ND | REQUIERE ESCALAR | REQUIERE ESCALAR | ND | REQUIERE ESCALAR |
| 10,000 | ND | ND | ND | ND | REQUIERE ESCALAR | REQUIERE ESCALAR | ND | REQUIERE ESCALAR |

[CALCULADO] 1/25 GPS también HOLGADO de disco120d, ingestión/CPU no certificadas. Con retención distinta cambia matriz. No concluir que 50 GPS están globalmente ACEPTABLES a partir de almacenamiento.

### Tres cifras pedidas

A. **Capacidad técnica probable**: [NO DETERMINADO] No existe cifra defendible de throughput de la instalación completa. ~185 GPS es únicamente techo matemático de disco120d, no capacidad técnica del servidor. Dar un número garantizado con 1–2 emisores sería inventarlo.

B. **Capacidad comercial conservadora**: [NO DETERMINADO] No hay máximo vendible validado 24/7. [ESTIMADO, propuesta] Piloto controlado por escalones 10→25→50, condicionado a backup/restore, latencia y margen verificados; no es autorización para vender50 ni una garantía de soporte. Esta propuesta de validación no reemplaza benchmark.

C. **Punto de escalamiento**: [CALCULADO] Para120d, máximo teórico185GPS con reserva; desde186 aumentar almacenamiento o reducir retención explícitamente aprobada. [ESTIMADO] Planificar revisión y prueba antes de100GPS; CPU/RAM/separación pueden requerir escalar mucho antes por reportes. No afirmar queCPU aguanta hasta185.

## 13. Riesgo adicional: agotamiento de IDs

[VERIFICADO] tc_positions.id integer, secuencia last_value=1,171,501, max_value=2,147,483,647, incremento1. [CALCULADO] Restan2,146,312,146 IDs; dividir por N×5,760. No se realizaron cambios de esquema.

| GPS | Tiempo hasta agotar secuencia, días de diseño |
|---:|---:|
| 100 | 3,726.24 |
| 250 | 1,490.49 |
| 500 | 745.25 |
| 1,000 | 372.62 |
| 2,500 | 149.05 |
| 5,000 | 74.52 |
| 10,000 | 37.26 |

[CALCULADO] Aproximadamente1.02años con1,000GPS y37.26d con10,000GPS. Retención DELETE no corrige agotamiento, secuencia no vuelve sola. Rollbacks/reintentos que consuman IDs pueden acortar estos tiempos.
[ESTIMADO] Antes de escalar revisar BIGINT y todas las referencias/compatibilidad Traccar, migración probada en staging. No proponer reset/reutilización deIDs en producción.

## 14. Backups y recuperación

[VERIFICADO] Inspección acotada de nombres/mtime/tamaños en /opt, /var/backups, /var/lib/pgsql y /home/opc, sin leer contenidos de respaldos. Hay copias de instalaciones/config/web Traccar y compose. Ejemplos: /opt/traccar.6153.bak, .6145.bak, .manual.bak; /opt/traccar/web.bak.20260918_* y web.bak.20260930-125844. Mtime del último nombre difiere de la fecha del nombre: no asumir fecha/cobertura por filename.

[VERIFICADO] Dos SQLite de un servicio distinto, /opt/n8n-gastos/backups/database-before-isolation.sqlite y database-before-performance-tuning.sqlite, 163,684,352B cada uno, mtime04/09/2026. NO son backup PostgreSQL ni prueba de recuperar n8n actual.

[NO DETERMINADO] No se encontró dump/pg_basebackup de Traccar en rutas acotadas, ni unidades con nombrebackup, ni coincidencias backup/pg_dump en cron revisado. No prueba inexistencia global; no se examinó cada archivo/disco/Oracle Console.

[VERIFICADO] archive_mode=off, por lo tanto no hay archivado continuo WAL configurado en esa instancia. [NO DETERMINADO] Réplicas, backup físico externo/OCI, frecuencia, último backupDB, tamaño, retención, cifrado, ubicación externa, restauración probada, RPO/RTO.

[ESTIMADO, riesgo crítico] Producción y DB sí están en la misma instancia. Sólo respaldos locales observados para config/web; si las únicas copias están ahí, perder instancia/volumen pierde servicio+datos+recuperación. Hace falta demostrar una copia externa independiente y restore en máquina aislada. Git respalda código, no las posiciones ni secretos/configuración completa.

## 15. Fallos y riesgo de pérdida

| Incidente | Efecto / diferencia |
|---|---|
| Pérdida instancia pero volumen sobreviviente | servicio caído; recuperación posible si volumen íntegro y acceso; no probado |
| Pérdida instancia+volumen | posible pérdida permanente DB/sesiones/config; recuperabilidad no demostrada |
| Corrupción PostgreSQL | servicio/datos dañados; sin backup externo probado podría ser permanente |
| Disco lleno | nuevas escrituras/WAL/logs fallan, ingestión se interrumpe; no implica automáticamente perder todas las filas previas |
| DELETE accidental | datos borrados; acceso sigue pero historial perdido; recuperación requiere backup/PITR no demostrado |
| Actualización fallida | rollback web local puede recuperar UI; no asegura rollbackDB ni datos |
| Caída prolongada | servicio no disponible; GPS pueden bufferizar según equipo, capacidad no determinada; replay de backlog genera pico |
| Pérdida DuckDNS/DNS/TLS | acceso por dominio interrumpido; DB no desaparece por eso; GPS impacto depende hostname configurado |
| Fallo servicio PostgreSQL | acceso/persistencia fallan; puede ser temporal si reinicia intacto, permanente si corrupción sin copia |

[ESTIMADO] RPO/RTO no asumidos. Backups deben ser de PostgreSQL16 y Evolution15, n8n, sesiones/config necesarias con secretos protegidos; jamás sólo SCP del frontend.

## 16. Costos y comprobación Oracle por Miguel

[NO DETERMINADO] Pagos actuales/costo mensual/free tier; no acceso Billing. Tampoco precios/IOPS/discos adicionales ni presupuesto500/1,000/2,500/5,000/10,000. No usar$0 ni multiplicar precio de una shape que quizá no cubra toda cuenta.

Miguel, READ-ONLY en Console:
1. Billing & Cost Management → Cost Management → Cost Analysis.
2. Show=Cost; fechas mes cerrado y mes actual; región mx-queretaro-1; compartment donde está instancia.
3. Grouping Service y después Service/SKU; revisar Compute, Block Storage, backups, Object Storage, red y otros; descargar tablaCSV para calcular.
4. Revisar Subscription Details/Invoices según permisos/cuenta y distinguir créditos/descuentos del costo de lista.
5. Compute → Instances → instancia → Boot/Attached block volumes: tamaños/VPU y pertenencia; Block Storage → Boot Volume Backups/Block Volume Backups: fecha/política.
6. Governance & Administration → Limits, Quotas and Usage: servicioCompute y región, A1OCPU/RAM/BlockStorage reales; no modificar cuotas.

[VERIFICADO DOCUMENTAL] Cost Analysis puede retrasarse hasta48h. [Oracle Cost Analysis](https://docs.oracle.com/en-us/iaas/Content/Billing/Concepts/costanalysisoverview.htm).
[NO DETERMINADO] Ruta UI exacta de factura aplicable a su modalidad/cuenta y permisos; si no aparece buscar Invoices/Subscriptions en Console. [Oracle service limits](https://docs.oracle.com/en-us/iaas/Content/General/service-limits/default.htm).

[CALCULADO, fórmula] Costo mensual/GPS=(Compute+volúmenes/VPU+backup externo+tráfico+monitoring+otros cargos netos verificados)/GPSactivos facturables. Incluir moneda/impuestos y definir neto vs lista. No hay numerador confirmado, por eso no hay costo/GPS.

## 17. Cuellos de botella: orden condicionado

- [ESTIMADO] Primero funcional: límite de reportes/Replay y frontend sin downsampling, incluso una unidad a15s.
- [ESTIMADO] Primero sostenido probable al crecer usuarios: CPU compartida y consultas históricas/dashboard, con n8n/Node compitiendo; rendimiento máximo no medido.
- [CALCULADO] Límite inexorable de tiempo: disco sin retención; 500GPS agota presupuesto~44d,1,000~22d.
- [ESTIMADO] A mediano volumen: cache/index working set, I/O/checkpoints/WAL y autovacuum, no sólo número conexiones.
- [ESTIMADO] Evolución/notificaciones: fanout por usuarios y reconexiones puede saturar aunque posiciones sean pocas; no existe prueba de entrega/cola auditada.
- [CALCULADO] SecuenciaINT falla aunque borremos historial; necesita plan de esquema.

No son un ranking medido ni causas probadas del corte WhatsApp de septiembre. Evolution open y tracking enabled no comprueban entregas. Diagnóstico de ese incidente sigue pendiente de logs/evidencia específica.

## 18. Escalamiento recomendado, sin cambios

[ESTIMADO] Propuestas de planificación, no hardware certificado ni cotización. Elegir CPU/RAM mediante staging, no simplemente cantidadGPS.

| Antes de | Medidas recomendadas | Presupuesto variable120d |
|---:|---|---:|
| 100GPS | backup externo/restore y retención; protegerReplay; medir si1CPU necesita ampliación; dashboard agregado/cache; monitoreo disco/CPU/DB/entregas | 58.75GB |
| 500GPS | ampliar almacenamiento para120d; másCPU según pruebas; separar n8n/Evolution si contención; planBIGINT; consultas resumidas y exports | 293.76GB |
| 1,000GPS | preferirPG separado y serviciosGPS vs automatización desacoplados si benchmark confirma; almacenamiento/IOPS medidos, backupPITR externo yBIGINT antes del horizonte | 587.52GB |
| 2,500GPS | PG dedicado, particiones/retención porventana probadas, jobs/colas y rate limits; aislarreports; capacidadred/protocolo medida | 1,468.80GB |
| 5,000GPS | evaluarpool/ingestión repartida con compatibilidadTraccar, DB robusta, archival y downsampling; SLA/RPO/RTO yfailover según negocio | 2,937.60GB |
| 10,000GPS | múltiplesnodos/DByservicios separados sólo con diseño probado;HAobservada, IDs64bit, backupsindependientes, capacidadpicos ylímitesporusuario | 5,875.20GB |

[ESTIMADO] Réplica lectura sólo si endpoints pueden enrutar reads y se tolera lag; no aumenta capacidad de escritura primaria automáticamente. HA sin automatización/pruebas no es SLA. A10/25GPS no se propone cluster innecesario; resolver riesgo de datos desdeahora.

## 19. Acciones priorizadas y checklist

P0 antes de comprometer SLA:
- [ ] Miguel demuestra backup PostgreSQL externo, política y restore aislado; incluir otrosstores.
- [ ] Confirmar política real posiciones/eventos/logs, no clave XML no reconocida.
- [ ] Definir historial prometido y límites Replay/frontend/backend consistentes.
- [ ] RegistrarBilling/free tier/cargos/quota y volúmenes OCI.
- [ ] Revisar divergencia de deviceids históricos y relojes; no borrar sin análisis.

P1 antes de crecer:
- [ ] Staging con GPS24/7/15s + usuarios/reportes + ráfagas; medir límite aceptable y margen.
- [ ] Alerta disco/WAL, CPU sostenida/GC/RAM, pool/latenciaDB/colas, errores y última entregaWA.
- [ ] Rotación logsDocker, crecimiento mensajes/CRM, resource isolation.
- [ ] PlanBIGINT probado paraposiciones/referencias; no resetdesecuencias.
- [ ] Dashboard server-side agregado/cache y Replay ventanas/downsampling/stream consumidor.

P2 operación:
- [ ] RPO/RTO, dueños deincidente, guardias, restore/rollbackensayados.
- [ ] CostoporGPS medido yrevisiónmensual; retención/export y archivalsegúncontrato.
- [ ] Doc SHA/workflowdesplegado yconfiguraciónoperativa sinsecretos.

## 20. Información no determinada y confianza

No determinado: facturas/créditos/AlwaysFree; volúmenes asociados no visibles; IOPS/VPU reales; backup remotoOCI/externo yrestore; heap/GC; límites máximos ingestión/usuarios/WS; queue/deliveryWA; políticaexactaPG/eventos/CRM/Evolution; reloj emisores; identidadreal de dosdevicesactivos; consulta globalrecentecancelada; frontend/workflow actualmente desplegado; tasas futuras deeventos/atributos/messages.

Confianza **ALTA** en hardware/shape/versiones/tamaños/contadores y claves/defaults inspeccionados. **MEDIA** en crecimiento: muestra no aleatoria y margen explícito. **BAJA / NO DETERMINADA** en límite de rendimiento/capacidad comercial: no se hizo prueba representativa. No vender estimaciones como hechos.

## 21. Reproducción segura y comandos usados

[VERIFICADO] Acceso SSH utilizado (PowerShell; lectura, forwards desactivados, no altera túneles existentes):

```powershell
& 'C:\Program Files\Git\usr\bin\ssh.exe' -F 'C:/Users/Miguel/.ssh/config' -o BatchMode=yes -o StrictHostKeyChecking=yes -o ClearAllForwardings=yes vigilateh-oracle '<comando READ-ONLY>'
```

[SUPUESTO] En Git Bash local, repo /c/Users/Miguel/vigilateh-web/traccar-web, un comando de inventario puede ser:
```bash
ssh -o ClearAllForwardings=yes vigilateh-oracle 'uname -m; nproc; free -b; df -B1 -T; docker stats --no-stream'
```

SQL de metadatos sinfullscans, ejecutar manualmente con accesoaprobado:
```sql
BEGIN READ ONLY;
SET LOCAL statement_timeout = '3s';
SET LOCAL lock_timeout = '1s';
SELECT pg_database_size(current_database());
SELECT relname,n_live_tup,pg_table_size(relid),pg_indexes_size(relid),pg_total_relation_size(relid)
FROM pg_stat_user_tables ORDER BY pg_total_relation_size(relid) DESC;
SELECT name,setting,unit FROM pg_settings
WHERE name IN ('data_directory','shared_buffers','max_connections','work_mem','archive_mode');
ROLLBACK;
```

Otros comandos realmente utilizados: systemctl is-active/show/list-timers/list-unit-files; ps -eo pid,comm,rss,%mem,%cpu; Docker ps/system df/inspect con salida filtrada; du -s -B1 y timeout15s; /proc/diskstats doslecturas; javap -c Keys delJAR instalado; XMLparse conallowlist; IMDSv2 sólo shape/shapeConfig/región/AD.
Consultas COUNTposiciones porPK indexonly, agregados pordevice, daily usando índices deviceid/fixtime; pg_column_size muestrasLIMIT; pg_sequences; information_schema.columns; pg_indexes; pg_stat_activity agregado. No consultas de teléfonos/coords ni bodies/logs de mensajes.
Enrepo: git status --short; git log -1 --format='%H %s'; rg y Get-Content sobre archivos citados. No fetch, add, commit, push, build/install ni escritura de src/deploy durante esta auditoría.

[NO DETERMINADO] No se puede reproducir todosnapshots exactos porque producciónsigueingiriendo. Lasconsultas debenconservar timeout yevitarCOUNTglobal repetido porrutina.

## 22. Handoff y siguiente decisión

[VERIFICADO] HANDOFF.md conserva la inspección previa local; se agregó anexo de producción con estas mediciones y separación de escenarios. Su frase previa de “no SSH” pertenece a aquella inspección: esta auditoría posterior sí tuvo autorización específica de sólo lectura.

Miguel debe confirmar: costo/Console; backups externos/restore; objetivo de retención; quiénes son los dos emisores; prioridad de parche retención/Replay/BIGINT; autorización futura de staging representativo. Esta auditoría no parchea nada.

## 23. Oracle Console — 04/10/2026, READ-ONLY

Alcance: sesión iniciada por Miguel, región Querétaro, compartimento raíz; cuotas AD-1. Sin pagos, upgrades, cambios de recursos ni reinicios. Sin guardar credenciales, OCIDs ni IPs.

### Cuenta y facturación

- [VERIFICADO] Cuenta gratuita, prueba finalizada. Banner advierte eliminación de recursos no Siempre gratis; no indica fecha concreta.
- [VERIFICADO] Suscripción Universal Credits Suspendida: inicio 16/08/2026, renovación 14/09/2026, contrato 0.00 MXN. No confundir con las instancias, que están ejecutándose.
- [VERIFICADO] Análisis de costos, 01–30/09/2026, sin filtro por instancia: 14.55 MXN estimados, todos Block Storage; Compute, Telemetry y Virtual Cloud Network 0. Del 01–04/10: 0 provisional, actualización aproximada de 24 horas.
- [NO DETERMINADO] Factura y cobro efectivo: pantalla exige cuenta de pago para consultar facturas. No se aceptó upgrade. El costo estimado no prueba cobro ni tarifa mensual futura.

### Inventario y límites

| Instancia ejecutándose | Shape | OCPU | RAM GB | Boot GB |
|---|---|---:|---:|---:|
| vigilateh-gps-gateway | VM.Standard.A1.Flex | 1 | 6 | 180 |
| instance-20260905-1416 | VM.Standard.A1.Flex | 1 | 6 | 47 |

[VERIFICADO] Compute AD-1: standard-a1-core-count límite/uso 2/2, disponible 0; standard-a1-memory-count 12/12, disponible 0. Límite regional separado no revisado.

| Cuota Block Volume AD-1 | Límite GB | Uso GB | Disponible GB |
|---|---:|---:|---:|
| total-free-storage-gb | 200 | 47 | 153 |
| total-storage-gb | 200 | 227 | -27 |

[VERIFICADO] Boot total 227 GB. Sólo el volumen de 47 GB muestra etiqueta listBootVolumes.alwaysFree; el de producción no muestra etiqueta gratuita. Sin block volumes independientes visibles. [NO DETERMINADO] Causa exacta de clasificación del volumen de 180 GB; reducir 27 GB no garantiza reclasificación automática.

[VERIFICADO] Volumen producción Balanced, 10 VPU/GB, 10,800 IOPS y 86.4 MB/s configurados, no rendimiento PostgreSQL medido. Clave administrada por Oracle; replicación desactivada.

### Backups y prioridad

[VERIFICADO] Producción: política de backup None, destino entre regiones None, pestaña backups sin elementos; aviso sin backup en últimos 7 días. Object Storage raíz/Querétaro: sin buckets, aproximadamente 0 bytes usados de 20 GiB. [NO DETERMINADO] Backups externos, otras regiones/compartimentos y restauración comprobada.

[RIESGO ALTO] Prueba vencida + advertencia de eliminación + volumen producción sin clasificación gratuita visible y sin backup OCI observado. No afirmar una fecha de eliminación ni ausencia global de backups.

Prioridades propuestas, NO ejecutadas: respaldar DB/config fuera del volumen y probar restauración; confirmar propósito/datos de segunda instancia; aclarar clasificación y discrepancia de cuotas con Oracle; evaluar consolidación/migración sólo con datos protegidos. No borrar recursos, reducir discos ni actualizar cuenta automáticamente.

### Evidencia y confianza

Pantallas: [Suscripciones](https://cloud.oracle.com/billing/subscriptions?region=mx-queretaro-1), [Costos](https://cloud.oracle.com/account-management/cost-analysis?region=mx-queretaro-1), [Facturas](https://cloud.oracle.com/invoices-and-orders/invoices?region=mx-queretaro-1), [Instancias](https://cloud.oracle.com/compute/instances?region=mx-queretaro-1), [Boot volumes](https://cloud.oracle.com/block-storage/boot-volumes?region=mx-queretaro-1), [Límites](https://cloud.oracle.com/limits?region=mx-queretaro-1), [Buckets](https://cloud.oracle.com/object-storage/buckets?region=mx-queretaro-1).

Documentación oficial consultada: A1 gratuito equivalente a 2 OCPU/12 GB, 200 GB combinados boot/block y cinco backups de volumen en región principal. No demuestra elegibilidad de un volumen concreto. Banner genérico Compute mostraba 4/24; aquí se usan cuotas reales 2/12. [Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).

Confianza ALTA en pantallas del alcance observado; MEDIA en interpretación de riesgo; NO DETERMINADO en cobro efectivo, causa de clasificación, fecha de eliminación y recuperación externa. No se revisaron todas las regiones/compartimentos ni se contactó soporte.

