# VigilaTeh — Fase 2: diseño de backup

04/10/2026. **BORRADOR PARA APROBACIÓN; NO INSTALADO, NO PROGRAMADO, NO EJECUTADO.** Aprobación recibida: diseñar, no implementar. Segunda instancia intocable hasta nueva instrucción. No upgrade/PAYG, nuevos accesos, cambios de red, reinicios, mensajes ni comandos GPS.

## 1. Resumen en cinco líneas

1. [SUPUESTO — propuesta] Copia primaria cifrada en PC/mini PC existente, fuera de OCI, más copia secundaria cifrada en Drive si cuota/budget lo permiten.
2. [SUPUESTO — propuesta] Dumps diarios completos de Traccar/CRM (PG16) y Evolution (PG15), configuración protegida y respaldo coherente de n8n/sesiones.
3. [SUPUESTO — propuesta] Rotación 14 diarios +4 semanales +6 mensuales; confirmar tamaños antes de contratar almacenamiento.
4. [VERIFICADO — documentación] Hasta cinco backups boot/block Always Free combinados en home region; complemento crash-consistent, no reemplazo de dump externo.
5. [NO DETERMINADO] RPO/RTO logrados, destino final, costo aplicable al boot 180 GB y restauración; requieren aprobación y Fase 3.

## 2. Hallazgos y alcance a proteger

Datos base [HISTÓRICO], del snapshot `docs/AUDIT-INFRA-20261003.md`, §§3,4,14. No son tamaños actuales ni tamaño de dump:

| Activo | Ubicación / dato observado | Diseño de captura |
|---|---|---|
| Traccar + CRM | PG16 host; base `traccar` 362,544,151 B; PGDATA `/var/lib/pgsql/16/data` 946,679,808 B | Dump de base completa, sin filtros; incluye `tc_crm_*`, secuencias, permisos, historial y changelog |
| Evolution | PG15 `evolution-postgres`; bind `/opt/vigilateh-whatsapp/postgres-data` 67,887,104 B | Dump lógico de todas sus bases de aplicación identificadas; `evolution` es nombre de referencia, verificar runtime |
| Sesiones Evolution | `/opt/vigilateh-whatsapp/evolution-instances`, 3,551,232 B | Captura coherente y cifrada; no iniciar una sesión restaurada contra WhatsApp real en staging |
| n8n | `/opt/vigilateh-whatsapp/n8n-data`, 51,372,032 B; imagen 2.39.8 observada | Workflow/credential exports cifrados + DB completa consistente + config/encryption key + binarios/custom nodes |
| Otro n8n histórico | `/opt/n8n-gastos/backups/`, dos SQLite de ~156 MiB | Confirmar propietario/uso; conservar mientras no se determine alcance; no asumir que reemplazan al n8n actual |
| Traccar | `/opt/traccar/conf/traccar.xml`, web, instalación/JAR y unidades systemd | Configuración cifrada, versión exacta y copia de artefactos recuperables |
| Nginx/TLS | `/etc/nginx/`, `/etc/nginx/conf.d/vigilateh-gps.conf`; ubicación TLS por confirmar | Config + material TLS privado sólo dentro de backup cifrado y acceso restringido |
| Automatización/CRM | `/opt/vigilateh-whatsapp/docker-compose.yml`, sidecar `crm-api/`, `.env`, scripts, cron/unidades | Archivos reales de server, migrations, manifiesto de versiones/digests; nunca `.env` en Git |
| WireGuard | [NO DETERMINADO] Servicio/config real | Incluir sólo si se confirma uso; claves únicamente en backup cifrado, jamás informe/log |
| Segunda instancia | [NO DETERMINADO] Contenido | Fuera de implementación actual; no detener, borrar ni conectar |

[NO DETERMINADO] Backend de DB n8n activo, nombre/usuario real de DB Evolution, rutas externas de binarios, extensiones PG, tablespaces, roles, claves de recuperación y permisos de destinos. Confirmación selectiva posterior sin imprimir secretos. El compose de referencia **no demuestra** configuración runtime.

## 3. Destinos: costo, riesgos y pasos propuestos

Precios revisados el 04/10; moneda original, sin conversión a MXN ni afirmar impuestos incluidos. Ninguna contratación/conexión/upload realizada.

| Opción | Costo / etiqueta | Ventajas y riesgos | Pasos tras aprobación |
|---|---|---|---|
| PC/mini PC ya existente | [ESTIMADO] 0 de suscripción incremental; electricidad, disco/UPS y hardware NO DETERMINADO | Independiente de OCI; riesgo robo/ransomware/equipo apagado. Mini PC apagado rompe RPO | Elegir disco con espacio suficiente, cifrado, carpeta restringida; recibir por acceso SSH existente; checksum; duplicado offline; probar restore |
| Google Drive | [VERIFICADO — documentación] 15 GB compartidos gratis; referencia Google One 100 GB USD1.99/mes. Precio final México/cuota libre NO DETERMINADO | Fuera de OCI; riesgo bloqueo de cuenta, OAuth/credenciales y cuota compartida | Autorizar cuenta/destino, comprobar cuota, subida cifrada mediante herramienta aprobada, volver a descargar/verificar; no carpeta pública |
| OCI Object Storage Standard | [VERIFICADO — documentación] Trial vencido Always Free: 20 GB combinados entre tiers, 50,000 requests/mes; 0 sólo dentro de elegibilidad/cuotas | No depende del boot, pero sí de la misma cuenta/proveedor/región. No sirve como única copia independiente | Confirmar home region y cuota; aprobar bucket privado/IAM mínimo, sólo objetos cifrados, alertas de uso; detener antes de exceder |
| Otro VPS (ej. DigitalOcean) | [VERIFICADO — tarifa pública] USD6/mes: 1 GiB RAM/25 GiB SSD; USD12/mes: 2 GiB/50 GiB. Espacio útil menor por OS; cuotas/tráfico/impuestos adicionales | Independiente de OCI, receptor disponible; requiere hardening, mantenimiento y otra cuenta. 25 GiB insuficiente para ejemplo de 48 GiB de rotación | Aprobar presupuesto/región/privacidad, acceso mínimo, recepción cifrada, cuotas; restore local independiente del VPS |

Fuentes: [Google One](https://one.google.com/about/plans?hl=es-mx), [OCI Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [tarifas VPS](https://www.digitalocean.com/pricing/droplets).

[SUPUESTO — recomendación] Empezar con PC/mini PC existente como copia externa verificable y segunda copia cifrada Drive según tamaño real; snapshot OCI adicional. Si equipo no estará encendido a diario, elegir destino externo siempre disponible y presupuestado. No comprar hardware ni plan ahora. Una carpeta sincronizada no sustituye rotación/versiones ni copia offline.

## 4. PostgreSQL: captura lógica sin detener producción

- [SUPUESTO — propuesta] `pg_dump` PG16 para `traccar`, PG15 para Evolution, formato custom `-Fc`, compresión moderada `-Z 3`, sin paralelismo. Dump completo, incluyendo CRM, secuencias/large objects; no copia caliente de PGDATA.
- [VERIFICADO — documentación] `pg_dump` crea snapshot consistente; lectores/escritores habituales pueden seguir. Toma locks ACCESS SHARE y puede entrar en conflicto con DDL; no es impacto cero. Custom comprimido permite restauración selectiva. [PG16 pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html), [PG15 pg_dump](https://www.postgresql.org/docs/15/app-pgdump.html).
- [SUPUESTO — propuesta] `--lock-wait-timeout=5s`, un dump a la vez, prioridad baja CPU/I/O; no migraciones/DDL simultáneas. Ventana inicial 03:00 America/Mexico_City (09:00 UTC), **horario de menor carga NO DETERMINADO**: confirmar antes de programar. Evitar competir con reportes, pruning y snapshots.
- [SUPUESTO — propuesta] Revisar CPU/disco/latencia antes/durante; abortar job, no servicios, si latencia se duplica sostenidamente o disco libre cae bajo umbral acordado. `nice`/`ionice` no limita trabajo del backend PG: necesitan observación real. Reintento limitado y alarma; no bucle permanente.
- [SUPUESTO — propuesta] Globals/roles por cluster con `pg_dumpall --globals-only --no-role-passwords`; restablecer passwords desde secreto cifrado separado. No poner URI/password en argv ni logs; usar peer autenticado/PGPASSFILE con permisos600 donde corresponda. Roles/grants definitivos por inventariar.
- [SUPUESTO — propuesta] Capturar baseline de conteos/secuelas/tablas dentro del **mismo snapshot exportado** que usa `pg_dump --snapshot`, mediante conexión read-only mantenida mientras dura el dump. Es diseño para Fase 3, no implementado en estos borradores. Evita exigir igualdad contra una DB que sigue recibiendo posiciones.
- [NO DETERMINADO] Consistencia transaccional conjunta Traccar↔Evolution↔sesiones: son almacenes distintos, dumps secuenciales no comparten snapshot. Registrar inicio/fin por activo y tolerancia temporal; consistencia coordinada requiere aprobación separada de quiesce, nunca asumirla.
- [HISTÓRICO] `archive_mode=off` en PG16; este plan de dumps no ofrece PITR ni RPO subdiario. Si se exige, diseñar WAL/backup físico en fase posterior; no cambiar configuración ahora.

## 5. Configuración, n8n y sesiones: coherencia y secretos

- [SUPUESTO — propuesta] Manifiesto allowlist de archivos/config reales, versiones de Docker/JAR, units/timers/cron y metadatos. Excluir PGDATA vivo, sockets/caches y logs sin control. No ejecutar ni publicar `docker compose config`/inspect completo, que puede revelar secretos.
- [SUPUESTO — propuesta] n8n: `export:workflow --all`, `export:credentials --all` sin `--decrypted`, con salidas separadas. Respaldar además DB, usuario/roles/settings, clave existente y binarios; no generar/reemplazar `N8N_ENCRYPTION_KEY`.
- [VERIFICADO — documentación] CLI exports no recuperan todo n8n; clave original es indispensable. Copiar SQLite vivo por tar puede ser inconsistente; usar SQLite online backup soportado si no se permite detenerlo. [Backup n8n](https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/backup-and-restore.md), [clave existente](https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/configuration-examples/set-a-custom-encryption-key.md).
- [SUPUESTO — propuesta] Si n8n usa SQLite, capturar con API online backup (herramienta disponible por confirmar), incluyendo WAL correctamente mediante esa API; no copiar sólo `database.sqlite`. Si usa PG, sumar dump propio al inventario. Verificar export flags con versión instalada antes de implementar.
- [NO DETERMINADO] Copia coherente de archivos de sesiones Evolution mientras cambian: requiere método soportado o ventana de quiesce explícitamente aprobada. Snapshot OCI es crash-consistent, no garantiza sesiones utilizables. Puede requerirse relink posterior y participación de Miguel; no probarlo enviando mensajes.
- [SUPUESTO — propuesta] Cifrar directamente mediante `age` con recipient público: private key de descifrado sólo fuera del servidor, en dos lugares controlados. Ninguna clave real en repo; confirmar disponibilidad sin instalar nada ahora. TLS, `.env`, credenciales y workflows completos son secretos incluso si exportados en JSON.

## 6. Integridad, rotación y alertas

[SUPUESTO — propuesta] Flujo: preflight → snapshot lógico/baseline → dumps/config consistentes → cifrado → SHA-256 ciphertext → transferencia → checksum leído en destino → prueba de descifrado/listado offline → marcador de éxito. Un exit0 del dump no demuestra recepción ni restore.

- Retener **14 diarios, 4 semanales, 6 mensuales**. Un mismo objeto puede tener varias etiquetas de retención; hasta24 versiones independientes como cota conservadora.
- Nunca rotar la última copia válida; sólo marcar candidatas después de confirmar nueva copia externa. En Fase 2, borradores sólo listan candidatos; ninguna eliminación programada.
- Temporal fuera del repo, permisos700/600, sin `set -x`, logs sin SQL/datos, endpoints o passwords. No guardar dumps ni manifests con datos privados en Git.
- Alerta a Miguel (canal a elegir, no clientes): exit no cero, backup externo >26h de antigüedad, checksum/descifrado fallidos, cuota destino>80%, staging lleno, restore periódico fallido. Heartbeat externo necesario para detectar servidor muerto: un timer en ese servidor no puede avisar entonces.
- Copia de descifrado offline y prueba mensual de restore; auditoría sólo fecha, tamaños, conteos, hashes y resultado, nunca contenidos de usuarios/posiciones/mensajes.

## 7. OCI boot-volume backups: red adicional, no sustituto

- [VERIFICADO — documentación] Always Free incluye **cinco backups totales simultáneos**, sumando boot y block, en home region. Si se alcanzan cinco, una nueva creación gratuita falla hasta liberar un slot; no asume cobro automático como sexto backup. [Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
- [VERIFICADO — documentación] Boot snapshot puede hacerse con instancia corriendo: crash-consistent, no exige reiniciar. No garantiza consistencia entre aplicaciones. [Boot backups](https://docs.oracle.com/en-us/iaas/Content/Block/Concepts/bootvolumebackups.htm).
- [SUPUESTO — propuesta] Reservar inicialmente **3 slots producción +1 slot de margen =4**, manteniendo quinto libre para otra protección aprobada. Alternativa futura 3 producción +1 secundaria +1 margen **sólo tras autorización sobre secundaria**. No backup de secundaria ahora.
- [SUPUESTO — propuesta] Mantener2 recientes de producción y1 punto previo a cambio; crear nueva copia en slot libre, esperar estado AVAILABLE/verificación antes de proponer eliminación de antigua. Manual/CLI con aprobación; ninguna política instalada, ninguna garantía de que políticas automáticas estén disponibles en este plan.
- [VERIFICADO — documentación] Backups cifrados en OCI; full/incremental son restaurables sin conservar una cadena manual. Tamaño puede superar uso actual del filesystem. Manuales no expiran automáticamente. [Block backups](https://docs.oracle.com/en-us/iaas/Content/Block/Concepts/blockvolumebackups.htm).
- [VERIFICADO — documentación] Backups fuera de gratuidad se facturan por Object Storage consumido; copias entre regiones pueden añadir transferencia. [FAQ facturación](https://www.oracle.com/cloud/storage/block-volumes/faq/). Tarifa pública Standard de referencia **USD0.0255/GB-mes** fuera de asignación; moneda/taxes/contrato final de esta cuenta NO DETERMINADO. [Lista oficial USD](https://www.oracle.com/se/a/ocom/docs/corporate/pricing/oracle-paas-and-iaas-global-price-list.pdf).
- [ESTIMADO] Ejemplo no gratuito: 40 GB efectivos ×0.0255 =USD1.02/mes; no usar tamaño nominal180GB como tamaño efectivo de snapshot. Es escenario comparativo, **no permiso de pagar** ni presupuesto garantizado.
- [NO DETERMINADO] Elegibilidad del backup del boot180 GB, cupo ya consumido por backups de otras rutas y home region confirmada de cuenta. Hay que verificarlos y obtener confirmación de costo0 antes de crear. **No prometer que nuestros cinco backups serán gratis** usando sólo regla general mientras volumen producción sigue sin etiqueta gratuita.
- [SUPUESTO — propuesta] Los5slots y los200GB son límites distintos; no contar un snapshot como disco adjunto ni equipararlo con20GB de bucket propio. Restore crea nuevo volumen, que sí consume cuota de volumen; con227/200 no hay capacidad de restore demostrada. No borrar producción para hacer espacio ni usar segunda como staging.
- [SUPUESTO — propuesta] Snapshot protege frente a pérdida del boot, pero comparte riesgo de cuenta/región; dump externo sigue siendo obligatorio. Restore OCI requiere plan separado, aislamiento y cupos: no se implementa ni prueba aquí.

## 8. Espacio y RPO/RTO propuestos

- [HISTÓRICO] Root libre136.26GiB; no actual. DB Traccar345.75MiB y Evolution PGDATA64.74MiB, n8n49MiB, sesiones3.39MiB aproximados; índices/WAL/tamaños físicos no son tamaño lógico comprimido ni se suman dos veces.
- [ESTIMADO] Presupuesto inicial **2GiB por conjunto** lógico/config, excluyendo imágenes Docker y web históricos duplicados. Es margen para diseñar, no dump medido. +25% almacenamiento externo: hasta60GiB para24copias de2GiB; si real0.5GiB, serían15GiB con margen. Drive15GB/OCI20GB pueden no alcanzar rotación completa.
- [SUPUESTO — propuesta] Staging máximo12GiB, un conjunto por ejecución; mantener al menos35GiB libres. Antes de ejecutar medir `df` y tamaño previsto; parar ante exceso, conservar copia válida. OCIsnapshot se almacena fuera del root y no requiere duplicar180GB en él.
- [ESTIMADO] Transporte2GiB a10Mbps ≈29min sólo datos; no incluye dump, cifrado, verificación ni restore. Ancho real NO DETERMINADO.
- [SUPUESTO — objetivo] RPO≤24h cuando diario externo completo; RTO inicial objetivo≤4h para recuperación lógica en máquina preparada. No son SLA logrados. Registrar antigüedad del snapshot válido (RPO) y reloj desde incidente hasta servicio local validado (RTO), incluyendo descarga/descifrado/restore/reconfiguración.

## 9. Restauración aislada y criterio de éxito de Fase 3

Secuencia propuesta [SUPUESTO], **requiere aprobación para ejecutar**:

1. PC/mini PC o VM local separada, DB nuevas PG16 yPG15, sin rutas a server/proveedores/GPS; interfaces locales. Preparar runtimes/versiones exactas e imágenes, no asumir que imágenes ARM de producción corren en PCx86. Dumps lógicos son portables, validar extensiones.
2. Descargar copia externa; comprobar SHA-256 del ciphertext, descifrar con clave externa y listar archivo `pg_restore --list`. Esto es preflight, no prueba de recuperación por sí solo.
3. Restaurar globals revisados/roles sin passwords reales fuera del almacén cifrado; DB nuevas, `pg_restore --exit-on-error --single-transaction --no-owner --no-privileges` para ensayo lógico. Restaurar grants/owners por manifiesto para ensayo operativo posterior. Jamás `--clean` contra producción.
4. Comparar contra baseline del mismo snapshot: conteos `tc_positions`, usuarios/dispositivos/eventos y todas `tc_crm_*`; constraints, secuencias y relaciones. Los1,171,500positions/4users/3devices históricos son referencia, no números que se fuerzan al restore nuevo. RevisarCRM7tablas y migrations001/002.
5. Restore n8n DB + config/clave + binarios; workflows desactivados y egreso bloqueado antes de arrancar. Evolution sesiones no conectadas al WhatsApp real, endpoints reemplazados por stubs; SMTP/webhooks/cron CRM/Traccar aislados. No abrir app con URLs reales de prod.
6. Probar login local/listado CRM/mapa con datos restaurados, lecturas y cifrado de credentials sin exponer su valor; no comandos físicos ni mensajes reales. Snapshotbootrestore, si aprobado, siempre volumen/instancia nueva aislada, nunca swap de producción.
7. Registrar tiempo, versión, hash, conteos y resultado. **Éxito sólo si existe backup externo completo y restore aislado validado**, no sólo snapshot o dump que termina.

[VERIFICADO — documentación] Restore ejecuta contenido del dump: usar sólo backups propios confiables; en aislamiento y con permisos mínimos. [PG restore](https://www.postgresql.org/docs/16/app-pgrestore.html).

## 10. Riesgos priorizados

| Prioridad | Riesgo etiquetado | Control propuesto |
|---|---|---|
| P0 | [NO DETERMINADO] Recuperación completa y clave disponible | Copia externa cifrada + descifrado/restore antes de cambios |
| P0 | [NO DETERMINADO] SQLite/sesiones coherentes | No tar de DB viva; confirmar backend/API de backup o ventana aprobada |
| P1 | [HISTÓRICO] 1CPU compartida | Dumps secuenciales, compresión baja y cancelar job ante impacto |
| P1 | [NO DETERMINADO] Elegibilidad snapshot180GB / restorecupos | Confirmación Oracle y cupos, sin borrar/upgrade |
| P1 | [SUPUESTO] PC apagado o destino/clave comprometidos | Segunda copia independiente, offline y heartbeat externo |
| P1 | [SUPUESTO] Staging provoca envíos reales | Egreso bloqueado/workflows desactivados antes de arranque |

## 11. Decisiones pendientes y siguiente paso

Miguel debe elegir/aprobar:

1. Destino externo primario/secundario, disco/cuota disponible y presupuesto máximo/moneda. No solicitar credenciales en chat.
2. RPO24h/RTO4h y ventana03:00MX; retención14/4/6 o variante según tamaño medido.
3. Custodia de dos copias de clave, alertas privadas y equipo aislado para restore.
4. Método coherente n8n/sesiones y si requiere ventana de pausa (ninguna autorizada ahora).
5. Confirmación elegibilidad/costo0/cupo de backupbootOCI antes de optar por la protección complementaria.

[VERIFICADO] Entregados diseño y tres scripts inertizados en `docs/backup-drafts/`: sólo guardas activas que terminan sin trabajo; comandos de ejemplo comentados, sin secretos. Sin instalaciones/timers/cron ni ejecución de scripts. No son una implementación lista para producción; transporte/rotación/alertas/baseline/coherencia deben implementarse en Fase 3 tras decisiones. **Detener aquí y esperar aprobación explícita de Fase 3.**
