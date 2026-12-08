# Fase C — Consolidación VigilaTeh — 07/10/2026

## 1. Estado y límites

**SOLO DISEÑO. NO EJECUTADO.** Única escritura: este documento local. No SSH, consola OCI, cambios de servicios/config/red, borrados, snapshots, cron, automatización ni commits. Stagings remotos y contenedores/volúmenes del restore local intocados.

Miguel acepta el test como **parcial**: API smoke verificado; mapa visual no verificado por bloqueo del harness QA, no por un fallo demostrado de VigilaTeh. Evidencia: `docs/RESTORE-INTEGRAL-AISLADO-20261007.md`, sección 10. No certifica RTO integral.

Decisiones CONFIRMADAS POR MIGUEL:

- Eliminar directamente `instance-20260905-1416`, sin snapshot, backup, SSH ni inventario de su contenido. Miguel asume pérdida de cualquier dato. No condicionar este paso a investigar la instancia.
- Eliminar `/opt/n8n-gastos/`; copia cifrada local verificada por SHA-256. No requiere restaurarlo previamente.
- WireGuard: primero reporte de lectura; retirar sólo si no es necesario para VigilaTeh, después de OK explícito.
- Boot de producción de 180 GB: consultar/verificar con Oracle; no asumir reclasificación gratuita.

**Todas las operaciones de escritura siguientes requieren aprobación explícita paso a paso antes de ejecutarse.** La decisión de eliminar no es autorización para ejecutar ahora este documento. No usar como script en bloque. No ampliar a otros recursos, paquetes, cuentas Linux, volúmenes o redes.

## 2. Evidencia existente y qué falta

| Pieza | Evidencia local | Estado actual |
|---|---|---|
| Segunda instancia | `docs/AUDIT-ORACLE-20261004.md`, §§2.2–2.3: 1 OCPU/6 GB, boot 47 GB | HISTÓRICO; contenido NO DETERMINADO y riesgo aceptado |
| Producción | Mismo reporte: `vigilateh-gps-gateway`, boot 180 GB; comparte VCN/subred con secundaria | HISTÓRICO; no borrar VCN/subred/security list compartidas |
| Gastos | `docs/AUDIT-CONSOLIDACION-20261007.md`, §3: unidad inactiva/deshabilitada, ningún mount Docker observado; carpeta 623398912 B | HISTÓRICO; confirmar que sigue sin consumidores antes del borrado en producción |
| Backup gastos | `docs/BACKUP-FASE-B-CIERRE-20261007.md`, §2: archivo 91340461 B con SHA coincidente | VERIFICADO transporte; restore NO DETERMINADO, aceptado para este retiro |
| WireGuard | `docs/AUDIT-CONSOLIDACION-20261007.md`, §4: interfaz UP/UDP51820, unidad inactive pero enabled; Nginx línea42 usa `10.77.0.2:5055` por wg0 | HISTÓRICO; uso actual NO DETERMINADO. Unidad inactive NO implica túnel apagado |
| Cuota | `docs/AUDIT-ORACLE-20261004.md`, §2.3: total227 GB, gratis47 GB, límite200 GB | HISTÓRICO, no medición actual |

Miguel ya declaró que no usa `/bench-osmand/` ni WireGuard. Sigue faltando comprobar otros consumidores y decidir retirar la ruta obsoleta de Nginx; no dejar silenciosamente un proxy roto.

## 3. Orden y checkpoints

1. Lectura WireGuard/dependencias y baseline de servicios; entregar reporte y esperar decisión.
2. Revalidar backup gastos, respaldar configs/unidad necesarias para rollback; eliminar gastos tras autorización de ese paso.
3. Si aplica: retirar ruta obsoleta Nginx, WireGuard y regla OCI UDP51820, con aprobaciones separadas.
4. Eliminar secundaria y su boot de 47 GB, directamente y sin snapshot.
5. Lectura de cuotas, recursos y servicios posteriores.
6. Confirmar con Oracle clasificación del boot de 180 GB y facturación; cierre documental.

Fallo de un guard o servicio VigilaTeh: detenerse, no continuar ni improvisar borrados. Si WireGuard debe conservarse o sigue ambiguo, omitir paso3 y solicitar permiso para continuar con los pasos independientes.

## 4. Ventanas y baseline

**Ventana 1 — Git Bash local**, directorio `/c/Users/Miguel/vigilateh-web/traccar-web`:

```bash
cd /c/Users/Miguel/vigilateh-web/traccar-web
ssh -o ClearAllForwardings=yes vigilateh-oracle
```

Ese comando es para una futura sesión autorizada. Evita solicitar los forwards del alias sin cambiar su configuración. Confirmar visualmente host `vigilateh-gps-gateway`, usuario `opc`; si no coincide, salir. No conectarse a secundaria.

**Ventana 1 — SSH producción**, directorio `/`:

```bash
cd /
hostname
id -un
systemctl is-active traccar nginx
sudo docker ps --format '{{.Names}} {{.Status}}'
df -h /
curl --max-time 10 -s -o /dev/null -w 'traccar=%{http_code}\n' http://127.0.0.1:8082/api/server
curl --max-time 10 -s -o /dev/null -w 'crm-health=%{http_code}\n' http://127.0.0.1:8090/api/crm/health
curl --max-time 10 -s -o /dev/null -w 'crm-no-cookie=%{http_code}\n' http://127.0.0.1:8090/api/crm/clients
```

Baseline esperado: Traccar/Nginx activos, health200, clients401. Guardar sólo estados, hora y metadatos. Sin docker inspect completo, .env, cookies ni contenidos de DB. n8n/Evolution: comparar sus contenedores y estado con baseline; no ejecutar workflows/envíos/acciones GPS.

## 5. Paso 1 — WireGuard READ-ONLY, todavía no retirar

**Ventana 1 — SSH producción**, directorio `/`. Ejecutar únicamente cuando se autorice la lectura:

```bash
systemctl status 'wg-quick@*' --no-pager --lines=0
systemctl show wg-quick@wg0.service --property=ActiveState,SubState,UnitFileState,MainPID,FragmentPath
sudo wg show interfaces
sudo wg show wg0 listen-port
sudo ss -H -ulpn | grep -w 51820
ip -brief link show dev wg0
ip route get 10.77.0.2
sudo wg show wg0 latest-handshakes | awk '{n++; if ($2>last) last=$2} END {print "peers_count=" n+0, "latest_handshake_epoch=" last+0}'
sudo wg show wg0 transfer | awk '{rx+=$2; tx+=$3} END {print "rx_bytes=" rx+0, "tx_bytes=" tx+0}'
```

No ejecutar `wg show` sin selector, `wg show ... dump`, `cat wg0.conf` ni mostrar peers/claves/endpoints. Los dos pipelines consumen campos sensibles internamente, sólo imprimen agregados. Comparar contadores tras una ventana acordada de observación pasiva; cero tráfico en una muestra NO prueba ausencia de uso. No instalar herramientas si falta wg.

Inventario/config saneada, **sin valores** de claves, hooks, direcciones o peers:

```bash
sudo python3 - <<'PY'
from pathlib import Path
import json, stat
p = Path('/etc/wireguard')
if not p.is_dir():
    print('wireguard_directory=absent')
else:
    for f in sorted(p.iterdir()):
        st = f.lstat()
        row = {'file': f.name, 'bytes': st.st_size, 'mode': oct(stat.S_IMODE(st.st_mode)), 'symlink': f.is_symlink()}
        if f.suffix == '.conf' and f.is_file() and not f.is_symlink():
            text = f.read_text(errors='replace')
            fields = {}
            for line in text.splitlines():
                if '=' in line and not line.lstrip().startswith(('#', ';')):
                    k, v = line.split('=', 1)
                    fields.setdefault(k.strip().lower(), []).append(v.strip())
            row.update(peer_sections=text.lower().count('[peer]'), private_key_present='privatekey' in fields,
                       preshared_key_present='presharedkey' in fields,
                       hooks_present=any(k in fields for k in ('preup','postup','predown','postdown')),
                       save_config_true=any(v.lower() == 'true' for v in fields.get('saveconfig', [])))
        print(json.dumps(row))
PY
sudo grep -RIlE 'bench-osmand|10\.77\.0\.|wg0|51820' /etc/nginx /etc/systemd/system /etc/cron.d /opt/traccar/conf /opt/vigilateh-whatsapp --exclude-dir=node_modules --exclude-dir=n8n-data --exclude-dir=evolution_instances --exclude='*.env*' --exclude='*.log*' --exclude='*.sqlite*'
```

El grep devuelve sólo nombres de archivos, nunca líneas/contenidos. Su alcance es acotado, no prueba ausencia exhaustiva. Permiso denegado/directorio ausente: registrar limitación, no ocultar como éxito. No leer todas las carpetas de datos para resolverlo.

Reporte requerido antes de decidir:

- Unidad/interface/listener, agregados de handshake/tráfico y dependencias detectadas.
- ¿VigilaTeh o el acceso administrativo usan wg0? Confirmación de Miguel, además de evidencia técnica.
- ¿Única referencia conocida es `/bench-osmand/`, prescindible por decisión humana? ¿Hay hooks que modifiquen firewall/rutas? Si los hay, revisión específica redacted antes de ejecutar wg-quick.
- La conexión SSH actual debe ser por la IP pública habitual, no por wg0; si no se puede confirmar, no retirar remotamente.

**Checkpoint:** SIN USO confirmado + OK explícito → diseñar/aprobar retiro exacto. SÍ EN USO → conservar y documentar consumidor. NO DETERMINADO → conservar, no inferir «sin uso» por unidad inactive.

Backup: ninguno necesario para esta lectura. Punto de no retorno: ninguno. Rollback: no aplica, no modifica estado.

## 6. Paso 2 — Eliminar gastos, con guard de producción

### 6.1 Backup ya existente (lectura local)

**Ventana 2 — PowerShell local**, directorio `E:\VigilaTeh-backups\2026-10-07\n8n-gastos`:

```powershell
Set-Location -LiteralPath 'E:\VigilaTeh-backups\2026-10-07\n8n-gastos'
$gastosBackup = Get-Item -LiteralPath '.\n8n-gastos-retry-0be5733b98.tar.gz.age'
$gastosHash = (Get-FileHash -LiteralPath $gastosBackup.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ($gastosBackup.Length -ne 91340461 -or $gastosHash -ne '7c8596a0e2665c56e3292d31fa3b6c0067e8f1b04d999f3f40dad5df630c949d') { throw 'ABORTAR: backup gastos no coincide' }
'Backup gastos: tamaño/SHA OK'
```

Esto no equivale a restore probado. No pedir/mostrar clave privada. No hace falta repetir backup PostgreSQL para este borrado independiente; las copias verificadas de Fase B siguen conservadas. Riesgo residual: cambios posteriores al snapshot no cubiertos.

### 6.2 Backup adicional de configuración para rollback

El tar de `/opt/n8n-gastos/` NO certifica que incluya su unidad externa en `/etc/systemd/system`. Antes de eliminar esa unidad o cambiar Nginx/WireGuard: respaldarlos cifrados. **Requiere aprobación explícita**, es una escritura nueva en producción; no usar ni limpiar stagings anteriores.

**Ventana 1 — SSH producción**, directorio `/`, después de autorizar:

```bash
set -euo pipefail
umask 077
consolidacion_dir=$(mktemp -d /var/tmp/vigilateh-consolidacion-XXXXXXXX)
consolidacion_sources=(etc/nginx etc/wireguard etc/systemd/system/n8n-gastos.service)
for consolidacion_optional in etc/systemd/system/n8n-gastos.service.d etc/systemd/system/wg-quick@wg0.service.d; do
  if sudo test -d "/$consolidacion_optional"; then consolidacion_sources+=("$consolidacion_optional"); fi
done
sudo tar -C / -cf - "${consolidacion_sources[@]}" | gzip -3 | age -r age10p8umgrjshpcztwfa6la7d8tw8ty228v3zuyu6p9euyvs8n2e95q90zw6r > "$consolidacion_dir/pre-consolidacion-configs.tar.gz.age"
sha256sum "$consolidacion_dir/pre-consolidacion-configs.tar.gz.age"
stat -c '%n %s bytes %a' "$consolidacion_dir/pre-consolidacion-configs.tar.gz.age"
```

Si falta una fuente, age, espacio o hay error: detenerse; no instalar, omitir ni sustituir sin decisión. Sin archivos en claro en disco, sin contenido impreso. Este backup incluye material sensible cifrado. Conservar y transferir por pull; nunca borrar staging aquí.

**Ventana 3 — Git Bash local**, directorio repo. Sustituir `XXXXXXXX` por el sufijo informado; no es un comando listo hasta tener esa ruta exacta:

```bash
cd /c/Users/Miguel/vigilateh-web/traccar-web
mkdir -p /e/VigilaTeh-backups/2026-10-07/consolidacion
scp -o ClearAllForwardings=yes vigilateh-oracle:/var/tmp/vigilateh-consolidacion-XXXXXXXX/pre-consolidacion-configs.tar.gz.age /e/VigilaTeh-backups/2026-10-07/consolidacion/
sha256sum /e/VigilaTeh-backups/2026-10-07/consolidacion/pre-consolidacion-configs.tar.gz.age
```

Comparar SHA contra origen antes de cambios; ambos deben coincidir. Escrituras locales/backup requieren aprobación. Las ocho configs previas son red de seguridad histórica, no sustituyen respaldo del estado inmediatamente anterior si cambió.

### 6.3 Guard, retiro de carpeta y unidad

**Ventana 1 — SSH producción**, directorio `/`. Lecturas de guard:

```bash
sudo test ! -L /opt/n8n-gastos
sudo realpath -e /opt/n8n-gastos
systemctl show n8n-gastos.service --property=ActiveState,UnitFileState,MainPID,FragmentPath
sudo findmnt -rn -o TARGET | awk '$0=="/opt/n8n-gastos" || index($0,"/opt/n8n-gastos/")==1'
sudo docker ps -aq | xargs -r sudo docker inspect --format '{{.Name}} {{range .Mounts}}{{.Source}} {{end}}'
```

Exigir resolución exacta `/opt/n8n-gastos`, sin symlink/submount/consumidor activo. Inspección Docker sólo mounts, no env. Si algo cambió respecto al snapshot, detenerse: no matar procesos ni contenedores automáticamente.

**Requiere aprobación explícita paso 2**, incluidos retiro de unidad y daemon-reload:

```bash
sudo systemctl disable --now n8n-gastos.service
sudo test "$(sudo realpath -e /opt/n8n-gastos)" = /opt/n8n-gastos
sudo test ! -L /opt/n8n-gastos
sudo rm -rf --one-file-system -- /opt/n8n-gastos
sudo rm -- /etc/systemd/system/n8n-gastos.service
sudo systemctl daemon-reload
sudo test ! -e /opt/n8n-gastos
systemctl show n8n-gastos.service --property=LoadState,ActiveState,UnitFileState
df -h /
```

No ejecutar el rm si cualquier guard falla. No borrar drop-ins desconocidos, cuenta/grupo `n8n-gastos`, Node global ni otros directorios. Si quedan drop-ins/referencias, reportar y pedir decisión. No confundir `daemon-reload` con reinicio de VigilaTeh.

Verificación posterior: repetir baseline de §4 y comprobar que n8n vigente sigue usando `/opt/vigilateh-whatsapp/n8n-data`; usuarios/dispositivos visibles y login habitual desde navegador de Miguel, sin compartir sesión. No enviar notificaciones de prueba sin aprobación.

**Punto de no retorno:** rm de carpeta/unidad. Reversible sólo por restauración de backup, no por deshacer rm. Rollback posible: descifrar el tar en entorno privado/aislado, confirmar rutas, restaurar carpeta y unidad con permisos originales; no habilitar/arrancar gastos por defecto. Restore gastos no probado: éxito de ese rollback NO DETERMINADO. Su ejecución requiere permiso nuevo.

## 7. Paso 3 — Retirar WireGuard sólo si aplica

Prerequisitos: reporte paso1 aprobado, sin consumidores necesarios, backup fresco cifrado verificado, acceso SSH independiente, hooks/SaveConfig revisados. No retirar por el mero estado inactive.

### 7.1 Dependencia Nginx

**Requiere aprobación explícita adicional:** retirar únicamente bloque `location /bench-osmand/` de `/etc/nginx/conf.d/vigilateh-gps.conf`. No cambiar proxies de Traccar/n8n/CRM, TLS, DNS ni otros location.

**Ventana 1 — SSH producción**, directorio `/etc/nginx/conf.d`:

```bash
cd /etc/nginx/conf.d
sudoedit /etc/nginx/conf.d/vigilateh-gps.conf
sudo nginx -t
sudo systemctl reload nginx
```

Operador elimina sólo el bloque indicado, revisando llaves. No pegar contenido del editor en el chat. `reload` únicamente si nginx -t termina OK; si falla, restaurar archivo desde backup y no avanzar. Edición exacta no automatizada porque el contenido vigente aún no se ha revisado. Repetir baseline público/interno. Confirmar destino de `/bench-osmand/` después del retiro: que no termine reenviado por otro location hacia wg0. Si se desea respuesta explícita 410, aprobación separada de ese cambio.

Rollback: restaurar exactamente config pre-cambio desde copia cifrada en privado, nginx -t y reload; mismo checkpoint de permiso. Este reload sí es cambio de producción, no parte de diagnóstico.

### 7.2 Interfaz, unidad y config

**Ventana 1 — SSH producción**, directorio `/`; **requiere aprobación explícita**:

```bash
sudo systemctl disable --now wg-quick@wg0.service
if ip link show dev wg0 >/dev/null 2>&1; then
  sudo wg-quick down wg0 >/dev/null 2>&1 || { echo 'ABORTAR: wg-quick down fallo; no borrar config'; exit 1; }
fi
sudo systemctl mask wg-quick@wg0.service
sudo test -f /etc/wireguard/wg0.conf
sudo test ! -L /etc/wireguard/wg0.conf
sudo rm -- /etc/wireguard/wg0.conf
systemctl show wg-quick@wg0.service --property=ActiveState,UnitFileState
sudo wg show interfaces
sudo ss -H -ulpn | grep -w 51820
```

El grep final sin coincidencias es esperado (exit1), no error por sí solo. Interface debe desaparecer y unidad quedar masked/inactive. wg-quick down se requiere si la interfaz persiste aun con unidad inactive. No usar `ip link delete` como fallback improvisado. No desinstalar wireguard-tools ni borrar plantilla `/usr/lib/systemd/system/wg-quick@.service`. No borrar claves auxiliares u otras interfaces/configs: fuera de este paso.

Rollback: restaurar wg0.conf desde backup privado con owner root/modo0600; unmask y recuperar estado de enable previo. **No basta systemctl start:** el snapshot tenía unidad inactive e interfaz activa; debe aprobarse cómo reconstruir ese estado. Levantar interfaz modifica rutas/hooks; requiere permiso. No imprimir claves.

### 7.3 Regla OCI UDP51820

**Ventana 4 — consola OCI**, región `mx-queretaro-1`, compartimento del proyecto; **requiere aprobación explícita**:

1. Producción `vigilateh-gps-gateway` → Primary VNIC → Subnet → Security Lists. Si aparecen NSG, revisar sus reglas también sin cambiarlas por defecto.
2. Abrir la security list realmente asociada; localizar únicamente ingress UDP destino51820 descrito WireGuard. Registrar source CIDR, rangos de puertos, stateless/stateful, descripción y objeto exacto para rollback (sin secretos).
3. Menú de esa regla → Remove/Delete → confirmar. No borrar lista, NSG, VCN, subnet ni rutas; son compartidos con producción.
4. Verificar regla ausente en objeto exacto y servicios web/GPS habituales intactos. Una regla comodín adicional podría seguir permitiendo UDP51820: reportar, no retirarla automáticamente.

Rollback: Add Ingress Rule con los campos registrados, no una regla inventada más amplia. Es reversible; el borrado de config sólo es recuperable vía backup. No prometer cierre externo completo por borrar una única regla.

## 8. Paso 4 — Segunda instancia: eliminación directa, sin snapshot

**Ventana 4 — consola OCI**, región `mx-queretaro-1`, compartimento correcto. **Requiere aprobación explícita paso4.** No SSH, inventario de servicios/datos, snapshot ni backup previo. La identificación del recurso en la consola es sólo prevención de eliminar producción, no verificación del contenido rechazada por Miguel.

1. Compute → Instances → abrir exactamente `instance-20260905-1416`. No seleccionar `vigilateh-gps-gateway`.
2. More actions → Terminate. En diálogo marcar **Permanently delete the attached boot volume** para retirar también sus47GB; confirmar Terminate.
3. Esperar estado Terminated. Storage → Block Storage → Boot Volumes: comprobar que el boot asociado a esa secundaria también está eliminado/Terminated, no simplemente Available.
4. Si el boot queda Available, no se liberaron esos47GB: registrar su asociación exacta con la secundaria y solicitar OK para borrarlo por separado. No eliminar otro volumen por coincidir sólo tamaño/nombre.

[Oracle: terminación de instancia](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/terminatinginstance.htm) permite eliminar el boot adjunto en el diálogo. Terminar sólo compute y conservar boot no libera ese almacenamiento. Otros volúmenes adjuntos no se borran por esta instrucción.

**Punto de no retorno:** confirmar Terminate + eliminación permanente del boot. **Rollback: IRREVERSIBLE** sin copia, deliberadamente no creada. Una instancia nueva no recupera datos y puede no tener capacidad disponible. No hay promesa de recuperación ni de IP conservada.

No borrar VCN/subred/default security list, IP reservada, políticas IAM, tenancy, backups existentes, buckets u otros recursos. Si quedan recursos de la secundaria, listarlos como pendientes, no ampliar esta eliminación.

## 9. Paso 5 — Verificaciones post-limpieza READ-ONLY

**Ventana 4 — consola OCI**, misma región/compartimento y revisar otros compartimentos sólo para contabilizar cuotas, sin borrar:

1. Compute → Instances: producción Running; secundaria Terminated. No modificar shape de producción.
2. Boot Volumes y Block Volumes: producción180GB conservado, secundaria47GB eliminada; contabilizar otros volúmenes si aparecen.
3. Governance & Administration → Limits, Quotas and Usage: filtros región/AD/compartimento correctos. Registrar fecha, límite, Used y Available para Compute `standard-a1-core-count`, `standard-a1-memory-count`, Block Volume `total-storage-gb`, `total-free-storage-gb` y réplica si disponible.
4. [SUPUESTO aritmético, no verificado] Si siguen siendo sólo esos dos recursos, total227−47=180GB; compute2→1OCPU y12→6GB. El uso **gratuito** puede no subir inmediatamente a180GB: anotarlo sin inferir elegibilidad. Capacidad liberada no garantiza crear nueva instancia.
5. Billing & Cost Management → Cost Analysis: filtrar Block Storage, región/compartimento y agrupar por recurso si la UI lo permite; fechas desde cambio. Registrar costos estimados y cargos de almacenamiento/rendimiento por separado. Cost Analysis puede tener retraso; costo0 no prueba clasificación.

**Ventana 1 — SSH producción**, `/`: repetir §4; unidad gastos no cargada, wg0 ausente sólo si se retiró. **Ventana 3 — Git Bash local**, repo:

```bash
cd /c/Users/Miguel/vigilateh-web/traccar-web
curl --max-time 15 -s -o /dev/null -w 'web=%{http_code}\n' https://vigilateh.duckdns.org/
curl --max-time 15 -s -o /dev/null -w 'crm-no-cookie=%{http_code}\n' https://vigilateh.duckdns.org/api/crm/clients
```

Esperado200/401. Miguel: login habitual, mapa, CRM, usuarios/dispositivos y reportes de lectura. No modificar cuentas originales, sus roles ni passwords. No publicar cookies/teléfonos. Fallo nuevo: detener, rollback sólo del cambio reversible pertinente tras autorización; la secundaria no puede recuperarse.

Backup/irreversibilidad/rollback de este paso: no aplica, lectura. No expandir a pruebas de carga, envío WhatsApp o comandos GPS.

## 10. Paso 6 — Boot producción180GB: confirmar con Oracle

La [documentación oficial Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) establece200GB combinados boot/block en home region y hasta5backups. Describe que, al liberarse capacidad gratuita, el servicio intenta convertir recursos de pago existentes. **No demuestra si/cuándo este boot específico será convertido ni el costo final de esta cuenta.** No crear snapshots ni cambiar tamaño/VPU para provocar reclasificación.

**Ventana 4 — consola OCI**, lectura:

1. Confirmar home region de tenancy en detalles de tenancy; que `mx-queretaro-1` coincide. Si no, registrar bloqueo de elegibilidad.
2. Storage → Block Storage → Boot Volumes → boot actualmente adjunto a `vigilateh-gps-gateway`: registrar OCID en privado, size180GB, estado, etiqueta Always Free/eligible si aparece, VPU/GB y replicación. No editar propiedades.
3. Repetir contadores de §9 y Cost Analysis cuando la consola actualice; documentar timestamps y cualquier demora. No hay SLA de reclasificación determinado aquí.
4. Help/Support → Support Center/Create Support Request, si la cuenta lo permite. **Enviar una consulta crea un registro externo: requiere aprobación explícita.** Si no hay soporte técnico disponible para el plan, usar canal oficial de cuenta/facturación ofrecido por Oracle; no actualizar a PAYG para abrir ticket sin decisión.

Texto preparado, sin secretos (OCID sólo en canal privado oficial):

> Tras eliminar el boot de47GB de la instancia secundaria, queda un boot de producción de180GB en nuestra home region. ¿Está clasificado como Always Free y exento de cargos de almacenamiento/rendimiento en esta tenancy? Si no, ¿cuál es el motivo y procedimiento soportado para reclasificarlo sin recrear ni perder producción? Confirmen si necesita acción manual, tiempo de actualización y riesgo de reclamación por fin de trial. Adjuntaremos OCID, región, VPU/GB y capturas de cuotas de forma privada.

Criterio de cierre: respuesta Oracle específica al recurso/cuenta + evidencia coherente de clasificación/cuota/facturación. Hasta entonces **RECLASIFICACIÓN NO DETERMINADA**. No concluir «gratis» sólo por quedar por debajo200GB, ni confundir etiqueta eligible con facturación confirmada. No resize, recreación, migración, snapshot, upgrade ni cambio de suscripción en este plan.

Backup necesario: ninguno para consultas. Punto de no retorno: ninguno técnico; envío ticket es registro externo. Rollback: no aplica. Si Oracle exige cambio operativo, nueva propuesta/aprobación independiente.

## 11. Preguntas previas a cualquier ejecución

1. ¿Quién ejecuta cada paso (Miguel o Codex con autorización nueva) y en qué ventana horaria? Esta sesión no ejecuta ninguno.
2. ¿Apruebas la lectura paso1 y el baseline, y después decidir por separado el retiro de `/bench-osmand/`, interfaz/unidad/config y regla OCI? ¿Hay algún acceso administrativo/dispositivo usando10.77.0.0/24 que debamos conservar?
3. ¿Apruebas el backup fresco cifrado de §6.2, su pull/verificación y retiro de `n8n-gastos.service` además de la carpeta? Mantener cuenta Linux/drop-ins desconocidos es el default; borrar esos objetos requiere otra decisión.
4. ¿La decisión de eliminar secundaria incluye explícitamente su boot47GB en el diálogo? Es necesario para liberar almacenamiento; no se pedirá revisar su contenido ni crear snapshot.
5. ¿Apruebas contactar a Oracle por canal oficial privado para confirmar180GB, sin upgrade ni cambios de suscripción? ¿Qué canal ofrece tu cuenta?
6. ¿Quién conserva acceso a la identidad age fuera del chat para un rollback eventual? No compartir ni entregar clave privada; confirmar únicamente disponibilidad.

No volver a preguntar si Miguel quiere guardar la secundaria/n8n-gastos: sus decisiones están tomadas. Las preguntas anteriores cierran ejecución, alcance exacto y rollback, no reabren el riesgo aceptado.

## 12. Checklist de autorización y cierre

- [ ] Reporte WireGuard de lectura actual revisado; clasificación USO / SIN USO / NO DETERMINADO.
- [ ] Aprobaciones de escrituras anotadas por paso; nueva ruta backup, hashes y rollback privados.
- [ ] Gastos backup revalidado; consumers/mounts ausentes; directorio exacto sin symlink/submount.
- [ ] Retiro WireGuard sólo si aplica; dependencia Nginx tratada, sin tocar proxies críticos.
- [ ] Secundaria y su boot correctos eliminados sin snapshot; producción/network compartida preservados.
- [ ] Cuotas y servicios/cuentas verificados, sin asumir facturación ni reclasificación.
- [ ] Oracle confirma caso180GB o queda explícitamente NO DETERMINADO.
- [ ] Ningún staging/backup local borrado; nada de automatización, cron, commits o limpieza adicional.

**Confirmación de entrega: NO EJECUTÉ NINGÚN PASO OPERATIVO. Sólo lectura de reportes locales/documentación oficial y creación de este plan. DETENIDO tras entregar.**
