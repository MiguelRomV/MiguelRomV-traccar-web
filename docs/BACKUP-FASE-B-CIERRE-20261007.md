# Fase B — cierre final — 07/10/2026

## Estado actual

**FASE B COMPLETA en el alcance acordado. VERIFICADO: core PostgreSQL restaurable; n8n-gastos cifrado, transferido y SHA-256 verificado.**

Miguel autorizó expresamente ejecutar ahora fuera de la ventana 03:00. Único reintento finalizado el 07/10/2026 a las 16:44:34 México (22:44:34 UTC). No se creó automatización. Cierre de transporte no equivale a prueba integral de recuperación de n8n/configs.

## Respaldos

| Componente | Evidencia | Estado |
|---|---|---|
| Traccar/CRM PostgreSQL16 | Restore local, 12/12 conteos exactos del snapshot, --list y 3 lecturas CRM | VERIFICADO: backup restaurable |
| Evolution PostgreSQL15 | Restore local, 37/37 conteos exactos del snapshot, --list | VERIFICADO: backup restaurable |
| Configs críticas | 8 archivos cifrados transferidos y SHA-256 idénticos | VERIFICADO: transporte; restore de configs NO DETERMINADO |
| n8n activo | 4/4 workflows y 1/1 credenciales, exports relacionales crudos cifrados | VERIFICADO: export/transporte; importación NO DETERMINADA |
| n8n-gastos | Único reintento exitoso, cifrado y pull verificado | VERIFICADO: transporte; restore NO DETERMINADO |

Destino: E:\VigilaTeh-backups\2026-10-07\. Trece archivos originales verificados en Paso 2 y nuevo cifrado de gastos: 14 archivos. Privada exclusivamente en PC; sin secretos en documentos.

### Reintento n8n-gastos verificado

| Archivo en PC | Bytes | SHA-256 destino | Estado |
|---|---:|---|---|
| n8n-gastos/n8n-gastos-retry-0be5733b98.tar.gz.age | 91340461 | 7c8596a0e2665c56e3292d31fa3b6c0067e8f1b04d999f3f40dad5df630c949d | OK: tamaño y hash coinciden con origen |

Origen: /var/tmp/vigilateh-step2-20261007-tjq341ys/n8n-gastos/n8n-gastos-retry-0be5733b98.tar.gz.age, permisos 0600 UID/GID 1000/1000. Pipe tar → gzip -3 → age, nice 19/ionice 3; sin archivo en claro. Tiempo reportado del job incluyendo SHA: 8.283 s.

Baseline de latencia: 1.379 ms, umbral: 2.758 ms; máxima observada 6.805 ms. Hubo picos >2x pero no 10 s consecutivos ni aborto. Disco libre antes: 146143330304 bytes; después: 146051895296 bytes, ambos sobre 35 GiB. Estos puntos no constituyen perfil completo de CPU/I/O ni certificación de ausencia de impacto.

SCP desde PC en modo pull completado, SHA-256 recalculado en destino. No descifrado/listado del tar ni restore de SQLite gastos: restaurabilidad NO DETERMINADA. No hubo warnings/nonzero exit del pipeline. Sin reintentos adicionales.

## RTO de recuperación de datos

| Base | Descifrado + restore |
|---|---:|
| PG16 Traccar/CRM | 14.172 s |
| PG15 Evolution | 1.313 s |

Excluye inicio/creación de contenedores, hashes, --list, consultas de validación y limpieza. RTO integral del servicio NO DETERMINADO. Los volúmenes y contenedores temporales se eliminaron; original .age intacto. Incidencia del primer controlador y repetición correcta: docs/BACKUP-FASE-B-PASO3-20261007.md.

## Staging remoto revalidado en solo lectura

[VERIFICADO] Ambos directorios existen, permisos 0700, UID/GID 1000/1000. Los trece SHA-256 y tamaños de artefactos finalizados coinciden con inventario Paso 2; no contenido impreso. Los archivos indicados tienen UID/GID 1000/1000.

| Ruta relativa a /var/tmp/ | Bytes | Permisos | Integridad |
|---|---:|---|---|
| vigilateh-step1-20261007-9tbnm5wb/evolution.dump.age | 192081 | 600 | SHA-256 coincide |
| vigilateh-step1-20261007-9tbnm5wb/measurement.json | 10140 | 600 | SHA-256 coincide |
| vigilateh-step1-20261007-9tbnm5wb/traccar.dump.age | 50201147 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/crm-api.env.age | 490 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/docker-compose.override.yml.age | 374 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/docker-compose.yml.age | 2599 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/n8n-key-config.age | 256 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/nginx-global.conf.age | 2534 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/nginx-vigilateh-gps.conf.age | 3028 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/traccar.xml.age | 3754 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/configs/wg0.conf.age | 403 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/n8n-gastos/n8n-gastos.tar.gz.age.partial | 88364280 | 600 | PARCIAL inválido |
| vigilateh-step2-20261007-tjq341ys/n8n/credentials.raw.json.age | 1599 | 600 | SHA-256 coincide |
| vigilateh-step2-20261007-tjq341ys/n8n/workflows.raw.json.age | 37370 | 600 | SHA-256 coincide |

El parcial de 88364280 bytes se conserva, NO válido ni transferido. No se borró staging ni se cambiaron servicios/config/red. Se ejecutó sólo lectura stat/SHA-256 vía SSH con ClearAllForwardings.

## Condiciones aplicadas al único reintento (ya finalizado)

- Únicamente tar /opt/n8n-gastos → gzip → age, nice 19/ionice clase 3; sin tar ni secretos en claro en disco.
- Mismo monitor Paso 2: GET local /api/server, 15 muestras previas, umbral 2x mediana del nuevo baseline, aborto tras 10 s consecutivos; piso 35 GiB y timeout de seguridad 180 s.
- Mantener separadas salidas nuevas, no sobrescribir parcial ni artefactos previos.
- Éxito: pull a PC y SHA-256 origen/destino; coincidencia no prueba restaurabilidad del tar por sí sola.
- Segundo fallo: no insistir; documentar diferido a Fase C y cerrar core con excepción conocida, sin iniciar Fase C.
- Aun con éxito, no limpiar remoto en este cierre: prohibición explícita vigente.
- No programación/cron, automatización ni ejecución fuera de ventana sin nueva autorización de Miguel.

## Próximos pasos recomendados, NO ejecutados

1. Reintento autorizado completado; no repetir ni limpiar staging sin nueva decisión.
2. Aprobar prueba aislada de importación/recuperación n8n y configs; evaluar RTO integral, sesiones/secretos y dependencias faltantes.
3. Decidir Fase C/consolidación sólo con backups validados y permisos específicos de borrado.
4. Diseñar y aprobar después rotación, monitoreo, alertas y backups periódicos; ninguna automatización instalada.
5. Definir fecha/criterios para limpieza de stagings; conservarlos hasta decisión explícita.

Referencias: docs/BACKUP-FASE-B-PASO1-20261007.md, docs/BACKUP-FASE-B-PASO2-20261007.md, docs/BACKUP-FASE-B-PASO3-20261007.md.

**PARADA FINAL. Sin Fase C, limpieza remota, automatización ni commits. Ambos stagings y el parcial anterior se conservaron.**

