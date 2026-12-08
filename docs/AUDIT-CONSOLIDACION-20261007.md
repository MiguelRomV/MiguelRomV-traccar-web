# VigilaTeh — Fase 3 / Fase A: verificación previa a consolidación

Fecha: 07/10/2026, America/Mexico_City. Primera muestra remota: 17:36:33 UTC (11:36:33 local); otras marcas registradas: 17:38:07 y 17:40:39 UTC. La consulta final de Nginx fue posterior, sin marca de cierre registrada. **SOLO LECTURA EN PRODUCCIÓN. PARADA ANTES DE FASE B.**

Repo local: `C:\Users\Miguel\vigilateh-web\traccar-web`; rama `vigilateh-custom`; HEAD `21206f0c2be624c3f71a2a8edbddbb2aeb723a3e` [VERIFICADO]. Fuentes previas, sin repetir su auditoría: [Oracle](AUDIT-ORACLE-20261004.md), [infraestructura](AUDIT-INFRA-20261003.md), [plan de backup](PLAN-BACKUP.md).

Autorización: handoff de Fase 3 adjunto por Miguel; SSH existente `vigilateh-oracle`, usuario efectivo `opc`, exclusivamente lectura. Miguel respondió sobre la segunda instancia: «no se como entrar bro». No se intentó acceder a ella ni se buscaron accesos alternativos.

## 1. Estado por fase

| Fase | Estado | Hecho / no hecho / motivo |
|---|---|---|
| A.1 Segunda instancia | NO DETERMINADO | Sin alias/usuario de acceso funcional confirmado por Miguel. No hubo conexión, cambios ni inventario de su sistema |
| A.2 `/opt/n8n-gastos/` | Inventario completado; independencia absoluta NO DETERMINADA | Servicio deshabilitado e inactivo, sin referencias activas encontradas en el alcance descrito. Candidato a limpieza, no autorización de borrado |
| A.3 WireGuard | Verificación completada; uso operativo actual NO DETERMINADO | Interfaz y listener presentes; Nginx tiene una dependencia configurada hacia el túnel. No recomendar retiro todavía |
| A.4 Reporte | COMPLETA | Este archivo; ninguna acción destructiva |
| B: medición, transferencia/cifrado y restore | NO INICIADA | Parada obligatoria después de A.4; falta confirmación de Miguel |
| C: consolidación/Oracle | NO INICIADA | Requiere aprobación posterior y backup/restore validados; no se accedió a OCI en esta fase |
| Automatización/snapshots/rotación | NO INICIADA | Aprobación separada; fuera de este trabajo |

Fase A global **PARCIAL**, por la falta de acceso a la segunda instancia y de confirmación funcional de la ruta WireGuard. No bloquearon el inventario seguro de producción, pero sí impiden recomendar esas eliminaciones.

## 2. Hallazgos por activo

| Activo | Evidencia y etiqueta | Recomendación |
|---|---|---|
| `instance-20260905-1416` | [HISTÓRICO] A1 1 OCPU/6 GB, Ubuntu 22.04, boot 47 GB, según auditoría Oracle de 04/10. [NO DETERMINADO] Datos, servicios y dependencia de VigilaTeh actuales; no SSH autorizado/configurado para esta instancia | **NO DETERMINADO / conservar por ahora**. No se puede afirmar «no contiene datos o servicios únicos» |
| `/opt/n8n-gastos/` | [VERIFICADO] 623,398,912 bytes asignados por `du`; SQLite principal y dos backups. [VERIFICADO] `n8n-gastos.service` inactivo/deshabilitado; ningún proceso o mount Docker revisado lo usa | **Candidato a eliminar, pendiente de aprobación**, preferiblemente conservar antes sus SQLite y configuración necesaria para recuperarlos. No prueba de recuperabilidad ni de independencia completa |
| `wg0`, unidad/config WireGuard y regla UDP 51820 | [VERIFICADO] Kernel: interfaz UP y listener 51820. [VERIFICADO] Nginx `/bench-osmand/` apunta a `10.77.0.2:5055`, ruta por `wg0`. [NO DETERMINADO] Necesidad de ese endpoint hoy | **CONSERVAR** hasta que Miguel confirme si la ruta es obsoleta. No retirar regla, interfaz, unidad ni configuración |
| Traccar/CRM/n8n/Evolution actuales | [VERIFICADO] Traccar/PG/Nginx activos y cuatro contenedores existentes. n8n actual usa `/opt/vigilateh-whatsapp/n8n-data`, no `/opt/n8n-gastos/` | **CONSERVAR**. Ningún servicio reiniciado, cambiado ni probado mediante acciones de negocio |

## 3. A.2 — Inventario de `/opt/n8n-gastos/`

[VERIFICADO] Inventario de nombres, tipo, tamaño y mtime, limitado a profundidad 2; `du -x --max-depth=2` con timeout de 15 segundos. No se leyeron filas, mensajes, credenciales ni contenido de los SQLite históricos.

### SQLite y archivos relevantes

| Ruta de servidor | Tamaño lógico bytes | mtime UTC | Clasificación |
|---|---:|---|---|
| `/opt/n8n-gastos/.n8n/database.sqlite` | 163,684,352 | 06/09/2026 14:46:46 | [VERIFICADO] SQLite 3.x; cabecera indica última escritura con SQLite 3.44.2 |
| `/opt/n8n-gastos/backups/database-before-isolation.sqlite` | 163,684,352 | 04/09/2026 15:00:40 | [VERIFICADO] SQLite 3.x; misma versión de cabecera |
| `/opt/n8n-gastos/backups/database-before-performance-tuning.sqlite` | 163,684,352 | 04/09/2026 23:00:03 | [VERIFICADO] SQLite 3.x; misma versión de cabecera |
| `/opt/n8n-gastos/.n8n/config` | 56 | 17/08/2026 02:43:54 | [VERIFICADO] Archivo presente; **contenido no leído** |
| `/opt/n8n-gastos/.n8n/n8nEventLog.log` | 571 | 06/09/2026 14:24:11 | [VERIFICADO] Metadata solamente; no contenido |
| `/opt/n8n-gastos/.n8n/n8nEventLog-{1,2,3}.log` | 63,718 / 63,700 / 34,669 | 06/09, 05/09 y 04/09 | [VERIFICADO] Metadata solamente; no contenido |

[CALCULADO] Cada SQLite mide 156.1016 MiB. Igualdad de tamaños **no demuestra** igualdad de contenido, integridad ni que los backups contengan el estado del principal. Tampoco mtime demuestra por sí solo que nadie lo utilice.

| Directorio | Bytes asignados por `du` |
|---|---:|
| `.n8n/` | 229,822,464 |
| `backups/` | 327,376,896 |
| `.cache/` | 66,199,552 |
| Total `/opt/n8n-gastos/` | **623,398,912** |

[CALCULADO] Total = **594.5195 MiB** de bloques asignados observados, no un espacio garantizado recuperable tras borrado. Diferenciar tamaños lógicos `stat` de bloques asignados `du`.

### Servicio y dependencias

- [VERIFICADO] `/etc/systemd/system/n8n-gastos.service`: `LoadState=loaded`, `ActiveState=inactive`, `SubState=dead`, `UnitFileState=disabled`, `MainPID=0`, `User=n8n-gastos`, `Result=success`.
- [VERIFICADO] Las líneas **10 y 11** de esa unidad contienen referencias a `/opt/n8n-gastos`. Se devolvieron ruta/número de línea/etiqueta de coincidencia, no el texto completo de las líneas.
- [VERIFICADO] Dependencias inversas systemd: únicamente la propia unidad; `WantedBy`, `RequiredBy`, `PartOf` y `TriggeredBy` vacíos en la consulta.
- [VERIFICADO] **266 procesos** inspeccionados: cero coincidencias de esa ruta en cmdline, cwd o descriptores abiertos; cero procesos ilegibles/desaparecidos contabilizados durante esa muestra. No se imprimieron argumentos de procesos.
- [VERIFICADO] Cuatro contenedores, incluidos los detenidos en `docker ps -a`: ninguno monta `/opt/n8n-gastos/`. Todos los metadatos de compose observados apuntan a `/opt/vigilateh-whatsapp/`.
- [VERIFICADO] No hay submounts cuyo destino empiece por `/opt/n8n-gastos` en la muestra de `findmnt`.
- [VERIFICADO] Dos búsquedas acotadas inspeccionaron **442 + 58 archivos** legibles: unidades de sistema/usuario, cron, Nginx, compose y scripts locales. Únicas coincidencias de la ruta: las dos líneas de `n8n-gastos.service`. Los 12 timers listados no mostraron una tarea de este proyecto.
- [NO DETERMINADO] Referencias mediante aliases/symlinks no seguidos, scripts externos no revisados, instrucciones almacenadas dentro de workflows activos, herramientas de otra máquina y uso histórico. No se examinó toda la máquina ni toda la base de n8n.

**Conclusión:** [VERIFICADO] No se encontró dependencia activa de VigilaTeh hacia esta carpeta en procesos, contenedores, cron/unidades/configs inspeccionados. [PROPUESTA] Candidata a limpieza después del backup de VigilaTeh y autorización explícita. No afirmar independencia absoluta ni que sus datos sean duplicados.

### n8n que sí está activo

- [VERIFICADO] Contenedor `n8n`, red host, compose `/opt/vigilateh-whatsapp/docker-compose.yml`; bind `/opt/vigilateh-whatsapp/n8n-data` → `/home/node/.n8n`.
- [VERIFICADO] SQLite activo: `database.sqlite` **27,914,240 B**, WAL **4,165,352 B**, SHM **32,768 B** en el snapshot.
- [NO DETERMINADO] Dependencias dentro de workflows activos: se omitió la lectura de tablas por existir WAL activo. No se copió DB/WAL, no se abrió una lectura que pudiera crear/modificar SHM, ni se trató una lectura `immutable` que ignore WAL como snapshot consistente.
- [VERIFICADO] No se exportaron workflows/credenciales ni se tocaron archivos de n8n. Backup de n8n/config sigue fuera de esta ejecución.

## 4. A.3 — WireGuard: instalado, interfaz activa y dependencia configurada

### Estado real

| Observación | Resultado |
|---|---|
| Herramienta instalada | [VERIFICADO] `/bin/wg`; `wireguard-tools v1.0.20210914` |
| Unidad concreta | [VERIFICADO] `wg-quick@wg0.service`: inactive/dead, MainPID 0; **enabled** |
| Plantilla systemd | [VERIFICADO] `/usr/lib/systemd/system/wg-quick@.service`; plantilla indirect, preset disabled. No confundir plantilla con instancia enabled |
| Interfaz kernel | [VERIFICADO] `wg0`, UP/LOWER_UP; existe aun con unidad inactive |
| Dirección local | [VERIFICADO] `10.77.0.1`; ruta `10.77.0.0/24` por el túnel |
| Listener | [VERIFICADO] UDP **51820** en IPv4 `0.0.0.0` e IPv6 `::` |
| Configuración | [VERIFICADO] `/etc/wireguard/wg0.conf`, 203 B, mtime 01/09/2026 18:14:45 UTC; archivos de claves presentes, **contenido no leído ni mostrado** |
| Pares configurados | [VERIFICADO] 1; sólo conteos agregados, sin identidades/endpoints/claves |
| Último handshake observado | [VERIFICADO] **15/09/2026 20:21:36 UTC** |
| Contadores acumulados | [VERIFICADO] RX **623,560,540 B**, TX **274,094,832 B**; ventana de acumulación NO DETERMINADA |
| Muestra pasiva de 2 segundos | [VERIFICADO] ΔRX=0 B, ΔTX=0 B. No prueba de inactividad sostenida |
| Zona firewalld explícita para `wg0` | [VERIFICADO] `no zone` (rc 2). **No determina** política efectiva, ACL, default zone ni exposición externa |

[NO DETERMINADO] Quién levantó la interfaz, por qué la unidad está inactive, propietario del peer y necesidad actual del túnel. No se ejecutó `wg-quick`, no se modificó configuración ni se enviaron paquetes de prueba.

### Dependencia comprobada en configuración de Nginx

[VERIFICADO] `/etc/nginx/conf.d/vigilateh-gps.conf`, **línea 42**, tiene un upstream en la ubicación **`/bench-osmand/`** dirigido a **`http://10.77.0.2:5055`**. Mtime observado del archivo: 11/09/2026 23:29:38 UTC; no demuestra por sí solo cuándo se cargó en memoria.

[VERIFICADO] `ip route get 10.77.0.2` devuelve `dev wg0 src 10.77.0.1`; la IP destino está cubierta por AllowedIPs de un peer. Sólo se emitió el booleano de cobertura, no claves o registros completos de peers.

[VERIFICADO] Otros destinos de Nginx en ese archivo son loopback: líneas 6/48 → 8082; línea 30 → 5678; línea 72 → 8090. Traccar configura DB en loopback 5432 y forwarding de eventos a loopback 5678. No se publicaron paths de webhook, queries ni credenciales.

[VERIFICADO] `/var/log/nginx/access.log`: **513,398 B** revisados, cero solicitudes coincidentes con `/bench-osmand/`. Último timestamp general parseado: 07/10/2026 17:29:55 +0000. No estaba presente `access.log.1` en las rutas consultadas. No se mostraron solicitudes, IPs de clientes, parámetros ni mensajes.

[NO DETERMINADO] Ventana temporal completa de ese log, otros logs/rotaciones, tráfico UDP/otros protocolos, config efectivamente cargada y uso desde otros clientes. Cero coincidencias aquí y handshake antiguo no permiten concluir «túnel prescindible».

### Bindings que exigen cautela

[VERIFICADO] En el snapshot, CRM 8090, Nginx 80/443, Traccar 8082 y n8n 5678 tienen listeners wildcard; abarcan la dirección de `wg0` **a nivel socket**. PostgreSQL 5432 y Evolution publicado 8080 están en loopback. Esto no demuestra acceso permitido por firewall/ACL ni conexión de un peer a cada aplicación.

[VERIFICADO] No se encontraron conexiones TCP establecidas con direcciones del rango WireGuard en la muestra `ss`; no cubre UDP, tráfico pasado ni conexiones intermitentes.

**Conclusión requerida:** **[NO DETERMINADO] uso operativo actual por VigilaTeh; [VERIFICADO] dependencia configurada del Nginx de producción.** Recomendación: conservar. Antes de retirar WireGuard, Miguel debe confirmar propósito de `/bench-osmand/` y de su destino. Si esa ruta debe seguir funcionando, retirar el túnel la rompe salvo cambio alternativo explícito y probado.

## 5. Riesgos de eliminación y confirmaciones pendientes

| Activo | Riesgo si se elimina ahora | Qué falta |
|---|---|---|
| Segunda instancia + boot 47 GB | Pérdida de servicios/datos únicos desconocidos; liberación de cuota no garantiza reclasificar producción | Acceso existente confirmado o inventario verificable aportado por Miguel; después autorización de eliminación y decisión sobre boot |
| `/opt/n8n-gastos/` | Pérdida del estado de n8n histórico, sus dos respaldos y config; podría impedir recuperar credenciales si config clave fuera necesaria | Confirmar dependencia funcional de workflows no revisados; decidir conservación previa de SQLite/config o renuncia explícita a esos datos |
| WireGuard | Romper `/bench-osmand/` o acceso de otro consumidor; interfaz UP no coincide con estado de unidad | Miguel confirma propietario/uso de endpoint/peer y si la ruta es prescindible; después autorización específica |
| Producción en general | Backup externo/restore todavía no demostrado; operar consolidación antes pone datos en riesgo | Fase B completa y validada antes de borrar cualquier activo |

[HISTÓRICO] Clasificación gratuita del boot de producción y liberación hipotética de 47 GB: conservan el estado NO DETERMINADO de Fases 1/2. No se reauditaron cuotas/métricas ni se contactó Oracle; no hubo liberación. Confirmación de Oracle sigue pendiente, no una inferencia automática.

[VERIFICADO] Hallazgo incidental: `ollama.service` está activo. [NO DETERMINADO] Pertenencia/uso; no se investigó ni se propone detenerlo en este alcance. Anotarlo para un inventario posterior si Miguel desea conservar exclusivamente VigilaTeh.

## 6. Comandos realmente utilizados y resultados

### Local

```powershell
Get-Content -LiteralPath 'C:\Users\Miguel\.codex\attachments\b8812c97-10a0-4c11-8a10-7598d66d5ee4\Texto pegado.txt' -Raw
git -C 'C:\Users\Miguel\vigilateh-web\traccar-web' status --short
git -C 'C:\Users\Miguel\vigilateh-web\traccar-web' branch --show-current
git -C 'C:\Users\Miguel\vigilateh-web\traccar-web' rev-parse HEAD
rg -l --glob '!*.env*' 'bench-osmand|10\.77\.0\.2|n8n-gastos|wg0' docs HANDOFF.md
```

También se consultaron rutas de `AGENTS.md`, existencia de SSH/config y documentos anteriores. No `fetch`, `add`, commit, push, build ni instalación. Estado inicial: sólo los cinco grupos no versionados de Fases previas (`HANDOFF.md`, tres documentos y `docs/backup-drafts/`); no modificaciones versionadas observadas.

### Transporte SSH

```powershell
& 'C:\Program Files\Git\usr\bin\ssh.exe' -F 'C:/Users/Miguel/.ssh/config' -o BatchMode=yes -o StrictHostKeyChecking=yes -o ClearAllForwardings=yes -o ControlMaster=no -o ControlPath=none -o ConnectTimeout=10 -T vigilateh-oracle '<consulta de lectura>'
```

Las consultas compuestas se enviaron por stdin a `sudo -n python3 -`; no se crearon scripts ni temporales en el servidor. Se verificaron identidad `vigilateh-gps-gateway`/`opc`, hora y uptime. Forwards desactivados sólo para estas conexiones, sin alterar túneles de Miguel.

### Consultas remotas y resultados resumidos

| Comandos / lectura selectiva | Resultado |
|---|---|
| `date -u +%FT%TZ`, `hostname`, `id -un`, `uptime`, `sudo -n true` | Identidad correcta; acceso lectura; uptime 35d23h44m; load 0/0/0 |
| `df -B1 -T /opt/n8n-gastos /` | Root XFS: total 174,843,756,544 B; usados 28,556,222,464 B; disponibles 146,287,534,080 B; 17% |
| `timeout 15s du -x -B1 --max-depth=2 /opt/n8n-gastos` + `stat`/inventario depth 2 | Tamaños/mtimes descritos; sin timeout ni errores |
| `file` de los tres SQLite históricos | SQLite 3.x, writer 3.44.2; no extracción de filas |
| `systemctl list-units --type=service --state=running --plain --no-legend --no-pager`; `systemctl list-timers --all --no-pager` | Servicios/timers existentes; sin acciones |
| `systemctl show n8n-gastos.service` con allowlist de propiedades; `systemctl list-dependencies --reverse --all --plain --no-pager n8n-gastos.service` | Inactive/disabled, sin dependencias inversas adicionales |
| `docker ps -a --format ...`; `docker ps -aq`; `docker inspect --format ...` | Sólo nombres, imagen/estado, puertos, network mode, dos labels compose y rutas de mounts; no inspect completo, Env ni argumentos |
| `/proc/<pid>/{comm,cmdline,cwd,fd}` | Conteo de coincidencias de ruta; no argumentos ni registros individuales sensibles en salida |
| `findmnt -rn -o TARGET` + filtro de prefijo | Cero submounts de gastos |
| Búsqueda Python de referencias en unidades/cron/Nginx/compose/scripts | Ruta + línea + tipo de coincidencia; no contenido completo, `.env` ni claves |
| `systemctl list-unit-files 'wg-quick@*' 'wireguard*'`; `systemctl list-units --all ...`; `systemctl show wg-quick@wg0.service` filtrado; dependencias inversas | Estado descrito; sin volcar logs/configs |
| `ip -brief link show type wireguard`; `wg show interfaces`; `wg --version`; `wg show wg0 listen-port` | Interfaz/versión/puerto confirmados |
| `wg show wg0 transfer`, `wg show wg0 latest-handshakes`, `wg show wg0 allowed-ips` | Capturados y filtrados **en remoto**; sólo sumas/fecha/conteos/booleano en salida, sin peer IDs ni claves |
| `ip -j address show dev wg0`; `ip -j route show table all`; `ip -j route show dev wg0`; `ip route get 10.77.0.2` | Dirección/ruta del túnel; default por `enp0s6`; dependencia de destino por wg0 |
| `ss -H -ulpn`, `ss -H -ltnp`, `ss -H -tnp state established` con filtros remotos | Listener 51820, bindings de aplicación y conexiones agregadas; sin endpoints de clientes |
| `firewall-cmd --get-zone-of-interface=wg0` | rc 2 / no zone; no cambio ni conclusión de ACL |
| XML Traccar, source sidecar y Nginx: campos/hosts/puertos seleccionados | Forwarding loopback; sidecar sin referencia literal examinada; upstream WireGuard localizado |
| Tail acotado de access log, máximo 2 MiB por archivo | Sólo conteos/timestamps; 513,398 B disponibles, cero coincidencias de ruta |

Las lecturas selectivas no imprimieron secretos, cookies, teléfonos, dumps, `.env`, claves ni peers completos. Procesos/archivos cambian durante la auditoría: no es una captura atómica.

## 7. Medición real vs. pasos no ejecutados

- [VERIFICADO] Tamaños y contadores reales de esta fase constan arriba. [CALCULADO] Root libre = 136.2409 GiB.
- [CALCULADO] Intervalo entre marcas 17:36:33 y 17:40:39 UTC: 4m06s; **no es duración total de auditoría, tiempo de backup ni RTO**. La consulta final no incluyó timestamp de cierre.
- [NO DETERMINADO] Tamaño/duración/CPU/I/O/latencia de dumps, SHA-256 de backups, descifrado, conteos de un snapshot exportado y RTO. **No hubo dump, transferencia, cifrado ni restore.**
- [HISTÓRICO] 1,171,500 posiciones, 4 usuarios, 3 dispositivos y 7 tablas CRM pertenecen al snapshot previo. No se reutilizan como baseline actual ni se presentan como conteos validados por un restore nuevo.

## 8. Incidencias y límites

1. [VERIFICADO] Sandbox local bloqueó inicialmente Git/MSYS; SSH MSYS falló antes de conectar (`NtCreateDirectoryObject`, acceso denegado). Se repitieron únicamente consultas autorizadas con ejecución escalada; después Git y SSH funcionaron. No se modificaron permisos de archivos ni accesos remotos.
2. [VERIFICADO] SSH emitió advertencia sobre intercambio no poscuántico. No se cambió SSH ni se actualizó el servidor.
3. [VERIFICADO] No se examinaron archivos `.env` ni el contenido de claves/config WireGuard. Filtrado de inspect y de estadísticas se hizo antes de emitir resultados.
4. [NO DETERMINADO] Workflows n8n con WAL activo: revisión interna omitida por coherencia/solo lectura. Symlinks y ficheros grandes/binarios se excluyeron de búsquedas; scripts fuera de rutas seleccionadas no están cubiertos.
5. [VERIFICADO] No había archivos `AGENTS.md` en las rutas padre/docs comprobadas. No es una búsqueda global de instrucciones en todo el disco.

## 9. Confirmaciones de Miguel y parada

Antes de eliminar: acceso/inventario de la segunda instancia; propósito actual de `/bench-osmand/`; destino de los datos históricos de gastos. Ninguno se da por resuelto.

Para **iniciar Fase B**, falta aprobación después de leer este reporte. También se deberá confirmar destino local y custodia age (gestor + USB offline; privada nunca en el chat) y disponibilidad de PG16/PG15 aislados. Los detalles contradictorios «cifrar en PC» / «llave pública en servidor» del handoff se deben cerrar antes del Paso B, sin improvisar ni instalar herramientas ahora.

**PARADA AQUÍ.** No se modificó servidor, segunda instancia, OCI, reglas de red, WireGuard, gastos, bases, servicios, cron/timers, workflows, `.env`, código, borradores de backup ni documentos previos. No hubo mensajes WhatsApp, comandos GPS, migraciones, snapshots, buckets, automatización, upgrade/PAYG, commit, push o fetch. Única escritura solicitada: este reporte local. Registros normales de acceso SSH/sudo del sistema no son cambios operativos realizados por esta auditoría.
