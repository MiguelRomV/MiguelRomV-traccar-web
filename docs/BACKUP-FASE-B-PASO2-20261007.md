# Backup Fase B — Paso 2 — 07/10/2026

## Resultado: PARCIAL; parada al cerrar Paso 2

[VERIFICADO] Trece archivos transferidos por SCP en modo pull y verificados por tamaño y SHA-256 origen/destino. Doce son cifrados age; measurement.json contiene metadatos no sensibles. Ningún dump fue descifrado.

[VERIFICADO] n8n-gastos se abortó por el límite de latencia aprobado. No se considera backup válido, no se transfirió ni se reintentó. Paso 3, limpieza y Fase C NO ejecutados. No commits/push, cambios de servicios/config/red, snapshots OCI ni cron.

## Destino y condiciones

- Destino: E:\VigilaTeh-backups\2026-10-07\.
- [VERIFICADO] E: local NTFS, DriveType 3, sin proveedor remoto; raíz/base sin reparse points. Espacio inicial: 156086870016 bytes (145.37 GiB), mayor que 10 GiB.
- [CONFIRMADO POR MIGUEL] Fuera de OneDrive/Drive. [NO DETERMINADO] Exclusión exhaustiva en la configuración de cada cliente de sincronización; comprobaciones de filesystem no prueban por sí solas esa exclusión.
- [VERIFICADO] Carpeta de fecha creada con ACL restringida a usuario actual, SYSTEM y Administrators. Subcarpetas configs y n8n.
- [VERIFICADO] Umbral de servidor: 35 GiB. Espacio previo observado: 146231300096 bytes (~136.18 GiB). No aborto por espacio; la causa del aborto fue latencia.
- [VERIFICADO] Sin llave privada generada, solicitada, leída ni copiada. Recipient público aprobado utilizado sin incluir claves en este informe.

## Inventario final en PC

Los hashes siguientes son los recalculados en destino, iguales a origen; ambos dumps coinciden además con los hashes aportados por Miguel.

| Archivo relativo al destino | Bytes | SHA-256 destino | Estado |
|---|---:|---|---|
| traccar.dump.age | 50201147 | `091502fdb22a8b36cdc23aa4ddb9afc100b20d810f0520f5edc2891d455a7d36` | OK |
| evolution.dump.age | 192081 | `17588848ec5964b32b9364e77d64c24593ae3b31e9ed2a4150c70036da879bd8` | OK |
| measurement.json | 10140 | `a4fec37912491cb4784820867567bc498634de9565effad7d398bfb296060aaa` | OK |
| configs/traccar.xml.age | 3754 | `1553f58823b96f0a7e8538cd118ca079db8cdf55f1401a8b8ffcc0508d278597` | OK |
| configs/nginx-global.conf.age | 2534 | `6f834e0d24c4e34da7d7ae5ad619cd14c883792515952372f57be6b2cd88ae40` | OK |
| configs/nginx-vigilateh-gps.conf.age | 3028 | `a11c35ae7534babe47107089148c4629e1d0fb55aa13745ef9b2b7e2625c3daa` | OK |
| configs/docker-compose.yml.age | 2599 | `ca80ef0dd1253c52ce59bd877cf0592e9b1e34c4f50e6bfc7baf32a9522f8c49` | OK |
| configs/docker-compose.override.yml.age | 374 | `d22b2b27d474e218570300ed7f83fe9022d9b6c4da7062aff52b330c034d43ba` | OK |
| configs/crm-api.env.age | 490 | `fd08d71cc5a6b53852ffa985fdee3d9650ef57748135879ffcb8044c1c76f2f3` | OK |
| configs/wg0.conf.age | 403 | `34f42cc4d5cf9fac7a2e7cdd6bd6d6b994ffed647ab08210a051eca4d10e9864` | OK |
| configs/n8n-key-config.age | 256 | `0bde0e2510481a5c5c19a84c0043eba5c1884c0270d5b06cc43c3763a58900e1` | OK |
| n8n/workflows.raw.json.age | 37370 | `d76440ea58a3eb1129cbfbc728a911a50f031629ef3a363c90927a7844b8f970` | OK |
| n8n/credentials.raw.json.age | 1599 | `ec9bd2872df71217feb3d7bfea2851890061d1b59ab88bd1906316c1f5d47a64` | OK |
| n8n-gastos/n8n-gastos.tar.gz.age | — | — | FAIL: aborto, no transferido |

## Orígenes y cifrado de configs

[VERIFICADO] Staging original intacto: /var/tmp/vigilateh-step1-20261007-9tbnm5wb/. Nuevo staging conservado: /var/tmp/vigilateh-step2-20261007-tjq341ys/, directorio 0700 y cifrados 0600.

| Archivo cifrado | Fuente |
|---|---|
| configs/traccar.xml.age | /opt/traccar/conf/traccar.xml |
| configs/nginx-global.conf.age | /etc/nginx/nginx.conf |
| configs/nginx-vigilateh-gps.conf.age | /etc/nginx/conf.d/vigilateh-gps.conf |
| configs/docker-compose.yml.age | /opt/vigilateh-whatsapp/docker-compose.yml |
| configs/docker-compose.override.yml.age | /opt/vigilateh-whatsapp/docker-compose.override.yml |
| configs/crm-api.env.age | /opt/vigilateh-whatsapp/crm-api/.env |
| configs/wg0.conf.age | /etc/wireguard/wg0.conf |
| configs/n8n-key-config.age | /opt/vigilateh-whatsapp/n8n-data/config |

Lectura de configs con nice/ionice y pipe directo a age: sin nuevas copias en claro en disco, sin imprimir contenido. WireGuard: sólo wg0.conf. No .env separado de n8n/Evolution encontrado en búsqueda acotada a /opt/vigilateh-whatsapp, profundidad 2, excluyendo data/node_modules; no afirmar ausencia fuera de ese alcance. Los compose con configuración inline quedaron cifrados.

## n8n 2.39.8: alternativa SQLite aprobada

[VERIFICADO] Se evitó CLI export: inicialización en /usr/local/lib/node_modules/n8n/dist/commands/base-command.js invoca migrate(). No se ejecutó export CLI ni migraciones.

- Fuente abierta mode=ro con query_only y transacción de lectura.
- Directorio de datos expuesto read-only mediante bind mount dentro de namespace privado temporal; comprobado ST_RDONLY antes de abrir SQLite. No alteró mounts del host.
- SQLite 3.34.1, API backup hacia :memory:, manejando WAL activo; no copia incompleta del .db en caliente, ni backup en claro en disco.
- Esquema real validado por PRAGMA table_info. Export workflows: workflow_entity, shared_workflow, project, tag_entity, workflows_tags, workflow_history. Credenciales: credentials_entity, shared_credentials, project.
- Campo credentials_entity.data conservado opaco, sin descifrar.
- Conteos originales de la misma transacción/snapshot comparados con conteos exportados.
- JSON generado en memoria y pipe a age. Finalización: 2026-10-07 22:16:46 UTC (16:16:46 México).
- [VERIFICADO] Después del proceso el mount del host seguía writable; servicios Traccar/PostgreSQL/Nginx activos y cuatro contenedores Up.

| Entidad | Original | Exportado | Validación |
|---|---:|---:|---|
| Workflows | 4 | 4 | OK |
| Credenciales | 1 | 1 | OK |

[VERIFICADO] N8N_ENCRYPTION_KEY: 0 referencias en los dos compose inspeccionados; variable ausente en Env del contenedor activo. Sólo se reportó presencia/ausencia, nunca valores. Archivo n8n-data/config conservado opaco como n8n-key-config.age para recuperación; no se inspeccionó ni imprimió su clave.

**Limitación:** formato n8n-readonly-raw-relational-v1, bundles relacionales crudos adaptados al esquema instalado; NO son JSON directamente importables con n8n import:workflow/import:credentials. Adaptador/restore probado pendiente. No constituyen backup completo de historial de ejecuciones, binarios ni toda la DB activa.

## n8n-gastos: aborto y pendiente

Pipeline secuencial nice/ionice tar /opt/n8n-gastos → gzip → age, sin tar en claro en disco.

- Baseline de latencia mediana: 1.246 ms.
- Umbral 2x: 2.492 ms; superado durante 10 segundos consecutivos.
- [VERIFICADO] Sólo se detuvo el job/pipeline de backup; no servicios de producción.
- Parcial remoto conservado: /var/tmp/vigilateh-step2-20261007-tjq341ys/n8n-gastos/n8n-gastos.tar.gz.age.partial.
- Tamaño parcial: 88364280 bytes. NO válido, sin SHA destino y no transferido.
- [NO DETERMINADO] Duración total exacta del intento y recuperación válida de ese archivo parcial. No se debe usar para restore.
- Reintento requiere autorización explícita y evaluación de ventana/carga. No se programó.

## Transferencia y cierre

SCP ejecutado desde PC con alias vigilateh-oracle, BatchMode, StrictHostKeyChecking, ClearAllForwardings; sólo pull. El servidor no recibió credenciales ni rutas de PC. Verificación local con Get-FileHash SHA256.

[VERIFICADO] Stagings y parcial preservados. Cifrado protege contenido; coincidencia SHA verifica transporte, NO prueba descifrado ni restaurabilidad. Paso 3 aislado y medición RTO pendientes de aprobación. No se revisaron/borraron segunda instancia, ollama ni otros servicios.

[NO DETERMINADO] Backup integral de todas las dependencias de recuperación más allá del inventario: sesiones Evolution, certificados TLS y archivos fuera del alcance no se deben dar por respaldados.

Documentos locales actualizados: este reporte y HANDOFF.md. Sin modificar src/, .env ni archivos de producción.

