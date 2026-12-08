# Cierre Fase C — Consolidación VigilaTeh

Nombre solicitado: 20261007. Cierre documental: **08/10/2026**, America/Mexico_City.

Evidencia: observaciones de la sesión y confirmaciones de Miguel. **VERIFICADO** significa observado en su comprobación correspondiente; **CONFIRMADO POR MIGUEL** identifica pruebas realizadas por él; **NO DETERMINADO/PENDIENTE** significa no demostrado o pendiente. Este documento no es una nueva auditoría del servidor ni una garantía de facturación futura.

## 1. Estado por bloque

| Bloque | Estado | Evidencia |
|---|---|---|
| 1 — Baseline + WireGuard read-only | EJECUTADO | Baseline sano; WireGuard inspeccionado sin cambios. |
| 2 — Backup configs | EJECUTADO | Cifrado y pull; tamaño/SHA coincidentes. |
| 3 — Eliminar gastos | EJECUTADO | Directorio y unidad ausentes; baseline posterior sano. |
| 4 — Retirar WireGuard | NO EJECUTADO | CONSERVADO por uso NO DETERMINADO. |
| 5 — Eliminar secundaria | EJECUTADO | Instancia y boot 47 GB Terminated; irreversible, sin snapshot. |
| 6 — Cuotas | EJECUTADO | Cuotas/costos observados; HTTPS público confirmado por Miguel. |
| 7 — Consulta Oracle | PREPARADA | Pendiente de envío manual por Miguel; NO ENVIADA por Codex. |

El smoke manual de login/mapa/CRM/reportes de esta fase no tiene confirmación específica en la evidencia disponible: **NO DETERMINADO**. Los curls no lo sustituyen.

## 2. WireGuard

**NO DETERMINADO → CONSERVADO**, por precaución. Miguel revisará su uso real antes de decidir cualquier retiro.

- Unidad `wg-quick@wg0.service`: inactive/dead, habilitada, MainPID 0.
- Interfaz wg0 UP/LOWER_UP; listener UDP 51820 en IPv4 e IPv6.
- Ruta a `10.77.0.2` por wg0, origen `10.77.0.1`.
- Un peer; handshake más reciente **15/09/2026**, epoch `1789503696`, 20:21:36 UTC.
- Agregados observados: RX **623560540 bytes**, TX **274112592 bytes**. No prueban uso actual por VigilaTeh.
- SSH de diagnóstico entró por IP pública, forwards desactivados.

**Matiz de evidencia:** el grep incluyó `/etc/nginx/conf.d/vigilateh-gps.conf` activo y backups históricos de Nginx con coincidencias de `bench-osmand`, `10.77.0.`, `wg0` o `51820`. No se puede afirmar que la única referencia sea un backup histórico. Nombres coincidentes no demuestran tráfico ni una dependencia funcional. `/bench-osmand/`, unidad, interfaz, config y regla OCI 51820 se conservaron.

## 3. Gastos y backup configs

### Gastos

- `/opt/n8n-gastos/` y `/etc/systemd/system/n8n-gastos.service`: eliminados; ausencia **VERIFICADA**.
- Unidad deshabilitada/detenida y daemon-reload ejecutado dentro de lo aprobado.
- Post: LoadState=not-found, ActiveState=inactive; sin drop-ins residuales observados.
- Guards previos: ruta real correcta, sin symlink, montajes ni consumidores Docker.
- Backup: `E:\VigilaTeh-backups\2026-10-07\n8n-gastos\n8n-gastos-retry-0be5733b98.tar.gz.age`.
- Tamaño: **91.340.461 bytes**.
- SHA-256: `7c8596a0e2665c56e3292d31fa3b6c0067e8f1b04d999f3f40dad5df630c949d`.
- Integridad de transferencia **VERIFICADA**; restore **NO probado, aceptado por Miguel**.

### Configs pre-consolidación

- Remoto conservado: `/var/tmp/vigilateh-consolidacion-euLD6Y4N/pre-consolidacion-configs.tar.gz.age`.
- Local: `E:\VigilaTeh-backups\2026-10-07\consolidacion\pre-consolidacion-configs.tar.gz.age`.
- Tamaño **9.427 bytes**, permiso remoto 0600.
- SHA origen/destino: `8185145faa485af7c0f476fd5588e69d5cd4d518612413cb2ae8ee069cd5ee7d`.
- Fuentes: Nginx, WireGuard, unidad gastos y drop-ins opcionales si existían.
- Pipe directo tar → gzip → age, sin archivo en claro; pull y hashes **VERIFICADOS**.
- Restore de este tar: **NO probado**. Hash coincidente no certifica recuperación funcional.

## 4. Segunda instancia

- `instance-20260905-1416`: **Terminated**, observado en OCI.
- Boot asociado **47 GB: Terminated/eliminado**, observado.
- Eliminación permanente autorizada, incluida la casilla del boot.
- **Irreversible, sin snapshot ni backup de la secundaria**; riesgo aceptado por Miguel.
- Producción `vigilateh-gps-gateway` conservada, en ejecución.

## 5. Cuotas OCI antes/después

Región `mx-queretaro-1`, AD `oajT:MX-QUERETARO-1-AD-1`, raíz. Formato **usado/límite**. Antes = lectura histórica previa a limpieza; después = observación de esta sesión.

| Contador | Antes | Después | Disponible después |
|---|---:|---:|---:|
| standard-a1-core-count | 2/2 OCPU | 1/2 OCPU | 1 OCPU |
| standard-a1-memory-count | 12/12 GB | 6/12 GB | 6 GB |
| total-storage-gb | 227/200 GB | 180/200 GB | 20 GB |
| total-free-storage-gb | 47/200 GB | 180/200 GB | 20 GB |
| total-replica-storage-gb | 0/0 GB | 0/0 GB | 0 GB |

Storage y réplicas se releyeron en Parte D, sin cambios. A1 corresponde a la lectura verificada de Parte C.

- Home region **QRO / Mexico Central (Querétaro), mx-queretaro-1**, confirmada en Tenancy Details y menú de regiones.
- Boot producción: **180 GB, Disponible, etiqueta explícita «Siempre gratis»** en detalle.
- Equilibrada, **VPU/GB 10**; replicación y ajustes automáticos desactivados.
- OCID cotejado con el recurso de costo histórico, omitido del reporte; Miguel lo adjuntará por canal privado.
- Clasificación actual visible: **VERIFICADA**. Garantía de cargos futuros/retroactivos o reclamación: **PENDIENTE DE ORACLE**.

## 6. Cost Analysis

Filtros: región mx-queretaro-1, raíz, BLOCK_STORAGE; agrupación por OCID. No se guardó un informe nuevo.

| Recurso | Septiembre 2026 | Octubre 1–8 parcial |
|---|---:|---:|
| Boot producción 180 GB | 14,55 MXN | 0,00 |
| Boot secundaria 47 GB | 0,00 MXN | 0,00 |
| **Total estimado** | **14,55 MXN** | **0,00** |

La consulta inicial de octubre sin filtro de servicio mostró cero en todos los servicios listados; la consulta focalizada confirmó Block Storage en cero. Septiembre es histórico, anterior a la reclasificación observada; la limpieza no modifica esa estimación. No se certifica su factura final, pago o posible ajuste/crédito.

OCI advierte que la factura puede diferir y que hay aproximadamente **24 h de retraso**. Octubre en cero es una señal favorable, no garantía universal de cargos futuros.

**Miguel: re-verificar alrededor del 10/10/2026**, unas 48 h después, mismos filtros y período actualizado, considerando el retraso. No se creó recordatorio ni automatización.

## 7. Baseline post-limpieza

Baseline SSH observado tras limpieza/terminación; **no se repitió SSH al elaborar este cierre**.

| Comprobación | Resultado |
|---|---|
| Host / usuario | vigilateh-gps-gateway / opc |
| Traccar / nginx | active / active |
| CRM, Evolution, n8n, PostgreSQL Evolution | Up |
| Disco raíz | Aproximadamente 137 GiB libres, 17 % usado |
| Traccar /api/server interno | 200 |
| CRM /api/crm/health interno | 200 |
| CRM clients interno sin cookie | 401 |
| HTTPS público web | 200, **CONFIRMADO POR MIGUEL** en PowerShell |
| HTTPS público CRM sin cookie | 401, **CONFIRMADO POR MIGUEL** en PowerShell |

El curl 000 previo fue transitorio: diagnóstico posterior 200/401, listener correcto, cero reinicios CRM. Causa exacta NO DETERMINADA. El fallo posterior de Git Bash de Codex (`NtCreateDirectoryObject`, acceso denegado) fue local; los curls públicos los realizó Miguel.

## 8. Pendientes NO DETERMINADOS y límites

- Consulta Oracle: pendiente envío manual, ticket y respuesta sobre condiciones definitivas.
- Re-verificación Cost Analysis 10/10/2026: pendiente, Miguel.
- Restore gastos: NO probado, aceptado; integridad verificada.
- Restore tar pre-consolidación: NO probado; integridad verificada.
- Recuperación completa/fiel de configs: NO certificada. Hubo descifrado/inspección y test local parcial con stubs, no restauración 1:1.
- WireGuard uso real: NO DETERMINADO, conservado.
- Smoke funcional manual de esta fase: sin confirmación específica.

Fase B validó PostgreSQL: **12/12 controles PG16 y 37/37 PG15**, contra sus snapshots. Restore medido: **14,172 s PG16; 1,313 s PG15**; no son RTO integral.

El test posterior aceptado fue **«RTO parcial con stubs»**: API smoke verificado; mapa visual no verificado por bloqueo del harness. Stubs/exclusiones: TLS autofirmado, Nginx adaptado, n8n sin historial/binarios, Evolution/sesiones fuera de alcance, imagen Traccar fuera del backup, CRM/frontend locales. No convertirlo en recuperación integral certificada.

## 9. Qué NO se tocó

- VCN, subred, NSG, IAM, tenancy, buckets y backups OCI.
- WireGuard, regla UDP 51820 y `/bench-osmand/`.
- Stagings `/var/tmp/vigilateh-step1-*`, `/var/tmp/vigilateh-step2-*`, backup nuevo de consolidación y demás stagings conservados, incluido el archivo incompleto n8n en `/tmp`.
- Backups originales en `E:\VigilaTeh-backups\2026-10-07\`.
- Entornos/contenedores/volúmenes del restore local: `vigilateh-rto-51cbfb09`, `vigilateh-option-a-8f1f5a44`, `stack-bd59fc08`.
- Configs en `C:\Users\Miguel\Documents\Codex\2026-09-12\hol\restore-configs-20261007\`.
- Código fuente, roles, passwords, credenciales y configuración de servicios VigilaTeh.

Gastos y secundaria sí se eliminaron dentro de la autorización. **Este documento es la única modificación de repositorio de este cierre**, explícitamente solicitada; no implica commit/push.

## 10. Confirmaciones finales

- Cero commits/push realizados por Codex en esta fase.
- Cero automatización, cron, snapshots o políticas OCI nuevos.
- Cero envíos a soporte por Codex.
- Cero cambios fuera del alcance autorizado.
- WireGuard conservado; backups externos con integridad de transferencia verificada. Restaurabilidad acreditada solo donde se ejecutó y validó un restore.
- Sin imprimir secretos, teléfonos, cookies o contenido de configs/dumps.
- No se certifica worktree limpio: el intento local de `git status --short` devolvió `fatal: this operation must be run in a work tree`. No se reparó ni cambió Git para sortearlo.

## 11. Recomendaciones post-Fase C

1. **Enviar consulta Oracle: SÍ recomendado**, manualmente por Miguel, para confirmación escrita. No realizar upgrade/compromisos económicos para acceder al soporte sin decisión separada.
2. Re-verificar costos 10/10 y registrar filtros/período/resultado.
3. Opcional: fase separada de restore completo de configs y RTO, resolviendo piezas faltantes. El test parcial anterior no lo certifica.
4. Evaluar política de backup OCI cuando se decida. El aviso «sin backup del volumen en los últimos 7 días» es esperado: no hay política configurada; los backups son externos. Consumiría capacidad/slots aplicables; **no se aprobó crear ninguno ahora**.
5. Rotación, automatización y cron: fase separada, NO aprobada.
6. Revisar WireGuard antes de decidir su retiro.

## Anexo — Consulta final Oracle, sin cambios (NO ENVIADA)

**Asunto: Confirmación Always Free del boot volume de producción de 180 GB**

Hola, equipo Oracle:

Nuestra región principal es `mx-queretaro-1`. Tras terminar una instancia secundaria y eliminar su boot volume de 47 GB, conservamos el boot volume de producción de 180 GB.

La consola muestra:

- Estado Disponible y etiqueta «Siempre gratis».
- Rendimiento equilibrado, VPU/GB 10; replicación desactivada.
- Cuotas de almacenamiento total y gratuito: 180 GB utilizados de 200 GB.
- Cost Analysis: septiembre de 2026, 14,55 MXN históricos; octubre del 1 al 8, 0,00 MXN estimados.

¿Pueden confirmar que este volumen está clasificado como Always Free y exento de cargos de almacenamiento y rendimiento?

**Dado que en octubre el boot de 180 GB muestra 0.00 MXN en Cost Analysis y las cuotas lo contabilizan como gratuito (180/200 GB), ¿podemos confirmar que está exento de cargos y que no habrá reclamación retroactiva o futura? ¿Existe algún escenario en el que un boot volume con estas características pueda volver a generar cargos sin intervención nuestra?**

Por favor, distingan entre ajustes de facturación retroactivos y reclamación o eliminación del recurso tras finalizar el período de prueba o por inactividad. ¿Qué condiciones aplican y qué notificaciones recibiríamos?

Si todavía requiere reclasificación, indiquen el procedimiento soportado sin recrear el volumen ni perder producción.

Podemos proporcionar el OCID y las capturas por un canal privado de soporte.

### Envío manual de Miguel

1. OCI Console → Help → Support Center.
2. Create Support Request, Billing/Account si está disponible; en otro caso, canal oficial que permita la cuenta.
3. Pegar texto anterior; adjuntar OCID/capturas solo por canal privado oficial, no en el chat.
4. Comunicar número de ticket. **Actualmente PENDIENTE**.

## Anexo — Respuesta de Oracle Support Chat (08/10/2026)

Oracle Support Chat respondió vía OCI Generative AI (bot):

Resumen validado por el asistente:

- Tenancy Always Free en mx-queretaro-1
- Boot volume de producción 180 GB, Balanced 10 VPU/GB, replicación desactivada
- Etiqueta "Siempre gratis" visible
- Volumen secundario de 47 GB eliminado
- Cuotas: 180/200 GB gratuitos
- Cost Analysis: sep 14.55 MXN, oct 0.00 MXN
- Sin upgrade a PAYG

Respuestas del asistente:

1. Con un único boot volume de 180 GB en Balanced dentro del límite de 200 GB Always Free en la región principal, la clasificación "Siempre gratis" debería eximir de cargos de capacidad y rendimiento en adelante.
2. El cargo de septiembre es consistente con haber excedido el límite combinado (180+47=227 GB) antes de la eliminación del volumen secundario. Al volver a 180 GB en octubre, el costo estimado 0.00 MXN concuerda.
3. Retroactivo: Oracle no suele recalcular cargos de periodos cerrados donde se excedieron límites. No debería haber cargos retroactivos adicionales por octubre en la medida en que permanezca ≤200 GB y en Balanced en la región elegible.
4. Cargos futuros sin cambios manuales solo podrían ocurrir si: (a) se excede el total de 200 GB (backups/snapshots/volúmenes adicionales), (b) se cambia a rendimiento High Performance o se habilitan características facturables, (c) se mueven recursos fuera de la home region o a un AD no elegible, (d) se superan otros límites del Free Tier.
5. Reclamación/eliminación por fin de trial o inactividad: recursos marcados como Always Free se conservan mientras cumplan límites y políticas de uso razonable. Con el volumen dentro de 200 GB y etiquetado "Siempre gratis", el riesgo es bajo.
6. Reclasificación: automática al volver a cumplir límites. No requiere recrear el volumen.

Estado: respuesta del bot. NO sustituye confirmación formal de Oracle. La clasificación definitiva sigue PENDIENTE si Miguel decide abrir SR formal. Miguel decide si abrir SR o no. Sin SR abierto hasta ahora.

Recomendación del asistente: la clasificación "Siempre gratis" debería ser definitiva sin acción adicional. Miguel re-verificará Cost Analysis el 10/10/2026.

## Referencias

- Observaciones y confirmaciones de la conversación: Fase B; PARADAS 2, 3, 5 y 7; cuotas/costos OCI; curls comunicados por Miguel.
- OCI Console: `/tenancy`, `/block-storage/boot-volumes`, `/limits`, `/account-management/cost-analysis`, región mx-queretaro-1.
- Documentación previa: `docs/PLAN-CONSOLIDACION-20261007.md`, `docs/BACKUP-FASE-B-CIERRE-20261007.md`, `docs/RESTORE-INTEGRAL-AISLADO-20261007.md`. No reauditoría de esos archivos en este cierre.

**FIN: cierre del alcance autorizado con pendientes explícitos. Detenido; ninguna acción posterior ejecutada.**
