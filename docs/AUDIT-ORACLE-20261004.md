# VigilaTeh — Auditoría Oracle, Fase 1

Fecha: 04/10/2026, America/Mexico_City. Alcance: lectura de consola OCI y configuración local; documentación oficial actual. Sin SSH a la segunda instancia, cambios de infraestructura, backups ejecutados ni commits.

## 1. Resumen en cinco líneas

1. [VERIFICADO] Las dos instancias están ejecutándose y comparten VCN/subred; consumen la cuota A1 de 2 OCPU/12 GB.
2. [VERIFICADO] Almacenamiento: 227 GB utilizados frente a 200 GB de límite; sólo 47 GB aparecen contabilizados gratuitos.
3. [ESTIMADO] Septiembre muestra 14.55 MXN de Block Storage; octubre 01–04 muestra 0 MXN. No demuestra un cobro bancario.
4. [NO DETERMINADO] Contenido y prescindibilidad de la segunda instancia, clasificación definitiva del volumen de producción y recuperación externa probada.
5. [VERIFICADO] No se modificó infraestructura; se entrega este checkpoint y se detiene el trabajo antes de Fase 2.

## 2. Hallazgos etiquetados

### 2.1 Alcance y evidencia

- [VERIFICADO] Consola: compartimento raíz, región `mx-queretaro-1`, dominio de disponibilidad `oajT:MX-QUERETARO-1-AD-1` para cuotas. No constituye inventario de todas las regiones/compartimentos.
- [HISTÓRICO] Base documental leída: `HANDOFF.md`, `docs/AUDIT-INFRA-20261003.md`, `docs/server/` y `docs/RUNBOOK-FASE-CDE.md`. Los datos SSH de producción pertenecen al snapshot anterior, no a una nueva medición.
- [VERIFICADO] Las únicas escrituras de esta fase son este informe y el apéndice de `HANDOFF.md`, solicitados en la tarea. No se consultaron archivos `.env` ni claves privadas.

### 2.2 Segunda instancia

Todos los valores de esta tabla son [VERIFICADO] en la consola durante esta fase:

| Campo | Valor |
|---|---|
| Nombre / estado | `instance-20260905-1416` / ejecutándose |
| Creación | 05/09/2026 20:24:18 UTC |
| Shape / recursos | `VM.Standard.A1.Flex`, 1 OCPU, 6 GB RAM |
| Red de shape | 1 Gbps, capacidad configurada, no rendimiento medido |
| Ubicación | AD-1, FD-2; capacidad on-demand |
| IP pública / privada | `160.34.222.187` / `10.0.1.69` |
| Imagen / usuario predeterminado | `Canonical-Ubuntu-22.04-aarch64-2026.08.25-0` / `ubuntu` |
| VCN / subred | `n8n-vcn` / `n8n-public-subnet` |
| Subred | Pública regional, `10.0.1.0/24` |
| Ruta | `Default Route Table for n8n-vcn` |
| VNIC / NSG | Una VNIC primaria adjunta; campo NSG sin valores |
| Boot volume | 47 GB, adjunto; creado 05/09 20:24:22 UTC, adjuntado 20:24:48 UTC |
| Cifrado observado | Cifrado en tránsito del volumen activado |
| Metadata / DR | Sólo IMDSv2; Full Stack DR no activado |
| Tags | Dos definidos: `Oracle-Tags.CreatedBy` y `Oracle-Tags.CreatedOn`; valor de identidad omitido |
| CreatedOn | `2026-09-05T20:24:17.642Z` |

- [VERIFICADO] No se observaron filas de block volumes adicionales adjuntos ni tags que expliquen el propósito aplicativo.
- [VERIFICADO] Producción, `vigilateh-gps-gateway`, también tiene 1 OCPU/6 GB, IP `163.192.155.192`, privada `10.0.1.3`, y comparte exactamente VCN/subred/ruta. Su VNIC primaria tampoco muestra NSG. La hipótesis inicial de redes distintas queda descartada.
- [VERIFICADO] La configuración SSH local inspeccionada contiene el alias `vigilateh-oracle`, dirigido a producción con usuario `opc`. No se identificó un alias funcional para la segunda instancia; no se leyó ni probó ninguna clave.
- [NO DETERMINADO] Servicios, Docker, sockets, cron, tamaños de datos, última actividad y logs internos de la segunda instancia. Falta confirmar un acceso SSH existente y autorizado; no se intentó obtenerlo.
- [NO DETERMINADO] Si contiene datos únicos o puede eliminarse. El nombre de la VCN no prueba que ejecute n8n; tampoco el estado Running prueba actividad útil. **No considerarla prescindible antes de inventario y respaldo.**

### 2.3 Cuotas y volúmenes

[VERIFICADO] Cuotas consultadas nuevamente en esta fase, raíz/AD-1:

| Servicio / límite | Límite | Uso | Disponible |
|---|---:|---:|---:|
| Compute `standard-a1-core-count` | 2 OCPU | 2 | 0 |
| Compute `standard-a1-memory-count` | 12 GB | 12 | 0 |
| Block Volume `total-free-storage-gb` | 200 GB | 47 | 153 |
| Block Volume `total-storage-gb` | 200 GB | 227 | -27 |
| Block Volume `total-replica-storage-gb` | 0 | 0 | 0 |

- [NO DETERMINADO] Cuotas regionales separadas y disponibilidad física de nueva capacidad. No confundir el límite AD-1 observado con una garantía de aprovisionamiento.
- [HISTÓRICO] Inspección de volúmenes del mismo 04/10, documentada en `docs/AUDIT-INFRA-20261003.md`, §23: boot secundario 47 GB con etiqueta Always Free (la UI mostraba `listBootVolumes.alwaysFree`); boot de producción 180 GB sin esa etiqueta. Ambos 10 VPU/GB, replicación desactivada, sin política de backup observada.
- [NO DETERMINADO] Clasificación definitiva de producción y tratamiento futuro por Oracle. Ausencia de etiqueta no basta para certificar una categoría facturable; el contador gratuito de 47 GB sí demuestra que no aparecen 227 GB como gratuitos.
- [ESTIMADO] Diferencia aritmética: 227−200 = 27 GB por encima del límite mostrado. No equivale a un procedimiento seguro de reducir disco ni a certeza de reclasificación.
- [HISTÓRICO] Volumen de producción: no se observaron backups OCI; detalle avisaba ausencia de backup en siete días. No se observaron buckets en raíz/Querétaro, confirmado nuevamente durante esta fase.
- [NO DETERMINADO] Backups externos, otras regiones/compartimentos y restauración probada. No afirmar inexistencia absoluta.

### 2.4 Trial, suscripción y costos

- [VERIFICADO] Banner actual: cuenta gratuita, prueba finalizada; advierte continuidad de recursos Siempre gratis y eliminación del resto con posible pérdida de datos. **No identifica por nombre un volumen, ni muestra aquí una fecha concreta de eliminación.**
- [HISTÓRICO] Consulta Billing del 04/10 en auditoría §23: suscripción Universal Credits Suspendida, inicio 16/08/2026, renovación 14/09/2026, contrato 0.00 MXN. Suspendida no significa que las instancias estén detenidas: ambas se observaron ejecutándose.

[ESTIMADO] Cost Analysis consultado en esta fase, agregado de la cuenta, sin filtros de recurso, agrupado por servicio:

| Periodo | Block Storage | Compute | Telemetry | Virtual Cloud Network | Total |
|---|---:|---:|---:|---:|---:|
| 01–30/09/2026 | 14.55 MXN | 0 | 0 | 0 | 14.55 MXN |
| 01–04/10/2026 | 0 MXN | 0 | 0 | 0 | 0 MXN |

- [VERIFICADO] La consola indica retraso aproximado de 24 horas de uso; octubre es parcial y provisional.
- [NO DETERMINADO] Atribución del importe a un volumen específico, cargos efectivamente facturados o debitados y ajustes posteriores. Estos costos estimados no son una factura.
- [HISTÓRICO] Invoices requería upgrade para continuar en la consulta previa del 04/10. No se realizó upgrade, se añadió tarjeta ni se revisaron movimientos bancarios.

### 2.5 Políticas oficiales vigentes consultadas

- [VERIFICADO — documentación] Always Free A1: 1,500 OCPU-h y 9,000 GB-h al mes, equivalentes a 2 OCPU/12 GB para tenancy Always Free. Almacenamiento combinado boot/block: 200 GB en home region, cinco backups. Una referencia antigua a 4/24 no debe prevalecer sobre cuotas actuales. [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
- [VERIFICADO — documentación] Oracle puede reclamar instancias inactivas cuando se cumplen conjuntamente criterios durante siete días: CPU percentil 95 inferior a 20%, red inferior a 20% y, para A1, memoria inferior a 20%. [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
- [HISTÓRICO] Snapshot SSH de producción: CPU 97–98% idle y memoria utilizada aproximadamente 34.18%; `docs/AUDIT-INFRA-20261003.md`. Son medidas puntuales.
- [NO DETERMINADO] Aplicación efectiva del reclamo a nuestras instancias: no se recuperaron series completas de siete días. CPU idle puntual no basta, ni RAM puntual de 34% garantiza exclusión. No se generó carga artificial.
- [VERIFICADO — documentación] Shape A1 flexible permite cambiar OCPU/RAM con imagen compatible, cuotas y capacidad suficientes; una instancia encendida se reinicia. Oracle advierte riesgo por cierre incorrecto de aplicaciones; IPs y volúmenes adjuntos se mantienen. No se abrió ni ejecutó una edición de shape. [Cambio de shape](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/resizinginstances.htm).
- [VERIFICADO — documentación] Los máximos del hardware A1 no son nuestra cuota: el límite real observado sigue siendo 2/12 y está agotado. [Compute Shapes](https://docs.oracle.com/en-us/iaas/Content/Compute/References/computeshapes.htm).
- [VERIFICADO — documentación] Al liberarse capacidad gratuita, Block Volume intenta convertir automáticamente volúmenes existentes de pago a Always Free; aplica elegibilidad y capacidad de home region. [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
- [NO DETERMINADO] Si/cuándo el boot de 180 GB sería reclasificado en esta cuenta. La política no autoriza borrar el volumen de 47 GB ni garantiza que esa acción resuelva nuestro caso.
- [VERIFICADO — documentación] Tras vencer trial, la cuenta puede seguir usando y aprovisionando recursos elegibles Always Free dentro de límites; recursos de pago usados durante trial pueden reclamarse si no hay upgrade. Exceder la asignación A1 gratuita tiene reglas adicionales de desactivación/eliminación; las cifras actuales 2/12 no demuestran ese exceso. [Free Tier y vencimiento](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm).
- [NO DETERMINADO] Fecha de reclamación de un recurso particular y elegibilidad definitiva del boot de producción. No trasladar plazos de Compute a Block Volume.

### 2.6 Seguridad de red

[VERIFICADO] Subred compartida: una security list, `Default Security List for n8n-vcn`, creada 16/08/2026 14:46:05 UTC. Diez reglas de ingreso, todas stateful; ninguna NSG asociada observada en las VNIC primarias de ambas instancias.

| Origen | Protocolo / destino | Etiqueta de evidencia |
|---|---|---|
| `0.0.0.0/0` | TCP 22, 80, 443 | [VERIFICADO] SSH y web permitidos |
| `0.0.0.0/0` | TCP 5222, 5013, 5009, 5023 | [VERIFICADO] Descripciones GPS/Traccar |
| `0.0.0.0/0` | UDP 51820 | [VERIFICADO] Descripción WireGuard |
| `0.0.0.0/0` | ICMP tipo 3, código 4 | [VERIFICADO] Permitido |
| `10.0.0.0/16` | ICMP tipo 3 | [VERIFICADO] Permitido |

- [VERIFICADO] Egreso: una regla stateful, todos los protocolos/puertos hacia `0.0.0.0/0`.
- [VERIFICADO] No hay ingreso observado para 5432, 5678, 8080, 8090 ni 8082, ni una regla TCP de todos los puertos en esa lista.
- [NO DETERMINADO] Firewalls/listeners internos de la segunda instancia, reglas de otras VNIC o alcance de toda la tenancy. Permiso OCI no demuestra que un servicio realmente escuche ni que esté autenticado. No hubo escaneo activo de puertos.
- [VERIFICADO] La misma política de subred alcanza ambas instancias; no cerrar puertos GPS ni cambiar reglas en esta fase.

## 3. Riesgos priorizados

| Prioridad | Hallazgo etiquetado | Mitigación pendiente, no ejecutada |
|---|---|---|
| P0 | [NO DETERMINADO] Recuperación externa probada; [VERIFICADO] advertencia trial/almacenamiento | Diseñar backup, aprobarlo, ejecutarlo y probar restore aislado antes de consolidar |
| P0 | [NO DETERMINADO] Datos únicos en segunda instancia | Inventario mediante acceso existente confirmado por Miguel; no eliminar |
| P1 | [VERIFICADO] SSH permitido desde Internet y red compartida | Revisar restricciones después de asegurar acceso alternativo; aprobación independiente |
| P1 | [VERIFICADO] Cuota A1 agotada; [NO DETERMINADO] reclasificación del boot | Aclarar elegibilidad con Oracle antes de plan de consolidación |
| P1 | [NO DETERMINADO] Criterios completos de inactividad | Revisar métricas de siete días, sin generar actividad artificial |
| P1 | [VERIFICADO — documentación] Resize reinicia instancia | Sólo plan posterior con backup, ventana y rollback; no ejecutar ahora |

## 4. Qué necesita decidir Miguel

1. [NO DETERMINADO] ¿Para qué se creó la segunda instancia y existe acceso SSH funcional ya autorizado? Confirmar alias/forma de acceso, **sin compartir claves privadas**. Si no existe, inventario interno queda pendiente.
2. [NO DETERMINADO] ¿Hay respaldo externo ya existente y evidencia de una restauración? Indicar ubicación sin credenciales.
3. [NO DETERMINADO] Confirmar con Oracle la clasificación del boot de 180 GB y su tratamiento tras trial; no inferirla del costo estimado.
4. [NO DETERMINADO] Aprobar explícitamente Fase 2, sólo diseño de backup; después se definirán RPO/RTO y destino. No incluye instalación, programación ni ejecución.

## 5. Siguiente paso y checkpoint

- [VERIFICADO] Informe Fase 1 entregado con límites explícitos; inventario interno secundario y cargos reales siguen pendientes. No se certifica cobertura total.
- [VERIFICADO] Trabajo detenido antes de Fase 2. No se realizaron Fases 2–5 ni cambios de aplicación/servidor/OCI.
- [NO DETERMINADO] La segunda instancia es prescindible: **no demostrado**. No recomendar borrarla para obtener cupo antes de respaldar y verificar contenido.

## Anexo: trazabilidad

- [VERIFICADO] Lecturas locales de estado: `git status --short`, `git branch --show-current`, `git rev-parse HEAD`. Rama `vigilateh-custom`; HEAD `21206f0c2be624c3f71a2a8edbddbb2aeb723a3e` al iniciar el cierre. Sin add/commit/push.
- [VERIFICADO] Páginas de consola consultadas: Compute (detalles/VNIC/boot/tags), Networking (subred/security list), Block Storage y Object Storage, [Limits](https://cloud.oracle.com/limits?region=mx-queretaro-1), [Cost Analysis](https://cloud.oracle.com/account-management/cost-analysis?region=mx-queretaro-1). Requieren sesión de Miguel; no se guardaron OCIDs, identidad de tags ni credenciales.
- [HISTÓRICO] Suscripción/facturas y detalle previo de volúmenes: `docs/AUDIT-INFRA-20261003.md`, §23; actualización anterior `HANDOFF.md`, §29.
- [ESTIMADO] Confianza alta en inventario visible, cuotas y reglas revisadas; media en interpretación de elegibilidad; baja en contenido secundario y recuperación, por falta de evidencia. Costos son estimaciones de consola, no certificación financiera.

## Ampliación autorizada: siete días de Monitoring y WireGuard

[VERIFICADO] Consulta READ-ONLY de ambas instancias en OCI Monitoring, namespace `oci_computeagent`, compartimento raíz/Querétaro. Ventana seleccionada: **27/09/2026 19:45:14.950 UTC–04/10/2026 19:45:14.950 UTC**. Se abrieron las tablas de valores, no sólo gráficas. No se modificó el agente, alarmas ni recursos: se cambiaron únicamente consultas/filtros de visualización.

[VERIFICADO] MQL ejecutado: `CpuUtilization[1d].percentile(0.95)`, `MemoryUtilization[1d].min()`, `NetworksBytesIn[1d].rate()` y `NetworksBytesOut[1d].rate()`. Cada flujo presentó siete puntos diarios. Fechas siguientes son las marcas mostradas por OCI, todas a las 19:30 UTC; conservar su alineación, no interpretarlas como días civiles mexicanos. Valores redondeados para presentación.

| Marca UTC | CPU P95 producción % | CPU P95 secundaria % | Memoria mínima producción % | Memoria mínima secundaria % |
|---|---:|---:|---:|---:|
| 28/09 | 5.3835 | 3.1308 | 33.7960 | 26.3839 |
| 29/09 | 5.5492 | 2.7397 | 35.0837 | 25.4641 |
| 30/09 | 5.6296 | 2.8920 | 31.8868 | 25.2466 |
| 01/10 | 5.8357 | 2.7777 | 32.6478 | 25.0681 |
| 02/10 | 5.6907 | 3.3652 | 31.5042 | 26.6444 |
| 03/10 | 5.4101 | 2.7638 | 31.5321 | 26.9099 |
| 04/10 | 5.3565 | 3.7114 | 32.0116 | 27.0195 |

| Marca UTC | RX producción B/s | TX producción B/s | RX secundaria B/s | TX secundaria B/s |
|---|---:|---:|---:|---:|
| 28/09 | 7022.94 | 2263.02 | 2600.52 | 1801.27 |
| 29/09 | 5820.20 | 1947.25 | 1701.10 | 1785.09 |
| 30/09 | 10282.11 | 3096.67 | 2567.08 | 2607.67 |
| 01/10 | 9855.26 | 5363.87 | 3798.95 | 5470.01 |
| 02/10 | 14809.78 | 4969.91 | 4498.02 | 4114.67 |
| 03/10 | 1261.68 | 1878.91 | 1885.16 | 1798.56 |
| 04/10 | 1468.27 | 1993.55 | 3273.04 | 1856.67 |

### Interpretación y límites

- [VERIFICADO] Todos los percentiles CPU diarios observados están por debajo de 20%; todos los mínimos diarios de memoria observados están **por encima**: mínimo global observado producción 31.5042%, secundaria 25.0681%.
- [ESTIMADO] La evidencia disponible **no respalda que ambas cumplan conjuntamente los tres criterios de inactividad** durante esta ventana: memoria contradice el umbral inferior a 20% para A1. Riesgo específico de reclamo por inactividad menor que el sugerido por CPU idle aislada; no equivale a inmunidad frente a otras políticas.
- [NO DETERMINADO] P95 único de toda la ventana, número de muestras crudas/gaps y algoritmo interno de Oracle. Los P95 diarios no son el P95 global, ni siete puntos agregados demuestran telemetría ininterrumpida.
- [VERIFICADO — documentación] `rate()` devuelve cambio medio por segundo; los contadores de red requieren tasa, no comparar bytes acumulados con porcentajes. [MQL](https://docs.oracle.com/en-us/iaas/Content/Monitoring/Reference/mql.htm), [métricas de Compute](https://docs.oracle.com/en-us/iaas/Content/Compute/References/computemetrics.htm).
- [ESTIMADO] Contra ancho nominal observado de 1 Gbps (125,000,000 B/s), suma conservadora de máximos RX+TX diarios: producción <0.017%, secundaria <0.008%. Es comparación orientativa de promedios, **no** el cálculo interno del criterio de red ni sus picos.
- [VERIFICADO — documentación] Criterios de reclamo deben cumplirse conjuntamente: CPU P95 <20%, red <20%, memoria <20% para A1 en siete días. [Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
- [VERIFICADO] Segunda instancia no modificada ni accedida por SSH; Miguel verifica acceso `ubuntu` por su cuenta. No se crearon llaves ni se intentaron vías alternativas.

### WireGuard en el snapshot conservado

- [HISTÓRICO] `docs/AUDIT-INFRA-20261003.md` y `HANDOFF.md` conservan inventario de servicios/procesos de producción, pero **no una observación específica de listener UDP 51820, interfaz wg o unidad wg-quick activa**. La búsqueda local de `wireguard|51820|wg0` sólo encuentra la regla OCI y documentación derivada.
- [VERIFICADO] OCI permite UDP 51820 y su descripción dice WireGuard. Es señal de intención/configuración de red, no prueba del servicio.
- [NO DETERMINADO] WireGuard instalado/activo, túnel operativo y último handshake en producción. No se hizo un nuevo SSH ni se leyó `/etc/wireguard` o una clave. Si Miguel desea confirmación actual, siguiente consulta separada de lectura: nombres de interfaces/unidades y socket 51820, sin mostrar peers/claves/configuración.

[VERIFICADO] Miguel aprobó Fase 2 sólo diseño. Se entrega `docs/PLAN-BACKUP.md`; ninguna operación de backup o restauración ha sido ejecutada.

## Ampliación autorizada: siete días de Monitoring y WireGuard

[VERIFICADO] Consulta READ-ONLY de ambas instancias en OCI Monitoring, namespace `oci_computeagent`, compartimento raíz/Querétaro. Ventana seleccionada: **27/09/2026 19:45:14.950 UTC–04/10/2026 19:45:14.950 UTC**. Se abrieron las tablas de valores, no sólo gráficas. No se modificó el agente, alarmas ni recursos: se cambiaron únicamente consultas/filtros de visualización.

[VERIFICADO] MQL ejecutado: `CpuUtilization[1d].percentile(0.95)`, `MemoryUtilization[1d].min()`, `NetworksBytesIn[1d].rate()` y `NetworksBytesOut[1d].rate()`. Cada flujo presentó siete puntos diarios. Fechas siguientes son las marcas mostradas por OCI, todas a las 19:30 UTC; conservar su alineación, no interpretarlas como días civiles mexicanos. Valores redondeados para presentación.

| Marca UTC | CPU P95 producción % | CPU P95 secundaria % | Memoria mínima producción % | Memoria mínima secundaria % |
|---|---:|---:|---:|---:|
| 28/09 | 5.3835 | 3.1308 | 33.7960 | 26.3839 |
| 29/09 | 5.5492 | 2.7397 | 35.0837 | 25.4641 |
| 30/09 | 5.6296 | 2.8920 | 31.8868 | 25.2466 |
| 01/10 | 5.8357 | 2.7777 | 32.6478 | 25.0681 |
| 02/10 | 5.6907 | 3.3652 | 31.5042 | 26.6444 |
| 03/10 | 5.4101 | 2.7638 | 31.5321 | 26.9099 |
| 04/10 | 5.3565 | 3.7114 | 32.0116 | 27.0195 |

| Marca UTC | RX producción B/s | TX producción B/s | RX secundaria B/s | TX secundaria B/s |
|---|---:|---:|---:|---:|
| 28/09 | 7022.94 | 2263.02 | 2600.52 | 1801.27 |
| 29/09 | 5820.20 | 1947.25 | 1701.10 | 1785.09 |
| 30/09 | 10282.11 | 3096.67 | 2567.08 | 2607.67 |
| 01/10 | 9855.26 | 5363.87 | 3798.95 | 5470.01 |
| 02/10 | 14809.78 | 4969.91 | 4498.02 | 4114.67 |
| 03/10 | 1261.68 | 1878.91 | 1885.16 | 1798.56 |
| 04/10 | 1468.27 | 1993.55 | 3273.04 | 1856.67 |

### Interpretación y límites

- [VERIFICADO] Todos los percentiles CPU diarios observados están por debajo de 20%; todos los mínimos diarios de memoria observados están **por encima**: mínimo global observado producción 31.5042%, secundaria 25.0681%.
- [ESTIMADO] La evidencia disponible **no respalda que ambas cumplan conjuntamente los tres criterios de inactividad** durante esta ventana: memoria contradice el umbral inferior a 20% para A1. Riesgo específico de reclamo por inactividad menor que el sugerido por CPU idle aislada; no equivale a inmunidad frente a otras políticas.
- [NO DETERMINADO] P95 único de toda la ventana, número de muestras crudas/gaps y algoritmo interno de Oracle. Los P95 diarios no son el P95 global, ni siete puntos agregados demuestran telemetría ininterrumpida.
- [VERIFICADO — documentación] `rate()` devuelve cambio medio por segundo; los contadores de red requieren tasa, no comparar bytes acumulados con porcentajes. [MQL](https://docs.oracle.com/en-us/iaas/Content/Monitoring/Reference/mql.htm), [métricas de Compute](https://docs.oracle.com/en-us/iaas/Content/Compute/References/computemetrics.htm).
- [ESTIMADO] Contra ancho nominal observado de 1 Gbps (125,000,000 B/s), suma conservadora de máximos RX+TX diarios: producción <0.017%, secundaria <0.008%. Es comparación orientativa de promedios, **no** el cálculo interno del criterio de red ni sus picos.
- [VERIFICADO — documentación] Criterios de reclamo deben cumplirse conjuntamente: CPU P95 <20%, red <20%, memoria <20% para A1 en siete días. [Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
- [VERIFICADO] Segunda instancia no modificada ni accedida por SSH; Miguel verifica acceso `ubuntu` por su cuenta. No se crearon llaves ni se intentaron vías alternativas.

### WireGuard en el snapshot conservado

- [HISTÓRICO] `docs/AUDIT-INFRA-20261003.md` y `HANDOFF.md` conservan inventario de servicios/procesos de producción, pero **no una observación específica de listener UDP 51820, interfaz wg o unidad wg-quick activa**. La búsqueda local de `wireguard|51820|wg0` sólo encuentra la regla OCI y documentación derivada.
- [VERIFICADO] OCI permite UDP 51820 y su descripción dice WireGuard. Es señal de intención/configuración de red, no prueba del servicio.
- [NO DETERMINADO] WireGuard instalado/activo, túnel operativo y último handshake en producción. No se hizo un nuevo SSH ni se leyó `/etc/wireguard` o una clave. Si Miguel desea confirmación actual, siguiente consulta separada de lectura: nombres de interfaces/unidades y socket 51820, sin mostrar peers/claves/configuración.

[VERIFICADO] Miguel aprobó Fase 2 sólo diseño. Se entrega `docs/PLAN-BACKUP.md`; ninguna operación de backup o restauración ha sido ejecutada.
