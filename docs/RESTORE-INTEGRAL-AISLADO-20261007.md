# Restore aislado — RTO parcial con stubs — 07/10/2026

## Estado actual: PARCIAL — smoke autenticado API OK; mapa NO VERIFICADO

La ejecución nueva `vigilateh-rto-51cbfb09` prevalece sobre los intentos históricos siguientes. Opción B pasó dentro de Docker; no relay ni puertos publicados. Login, CRM y reporte autenticados OK. El navegador de prueba se bloqueó antes de certificar el mapa. **RTO parcial con stubs completado: NO DETERMINADO.** Tiempo de pared hasta bloqueo: **961.109 s**; con parada: **981.937 s**. Detalle y límites en sección 10.

### Snapshot histórico del intento previo (no es el estado actual)

[VERIFICADO] Imagen n8n local idéntica por ID a producción, versión 2.39.8 ARM64; 4 workflows importados/inactivos, 1 credencial importada/asociada y descifrado interno correcto con la clave recuperada. n8n readiness 200 y cero ejecuciones.

[VERIFICADO] PG16 restaurado nuevamente, 12/12 conteos exactos; Traccar 6.15.3, CRM health y frontend responden 200 dentro de la red aislada.

[BLOQUEADO] Docker no publicó el puerto Nginx desde la red internal en esta PC. NetworkSettings.Ports muestra 443/tcp sin bindings efectivos. Puerto loopback explícito también terminó en ConnectionRefusedError/WinError 10061. No se abrió egreso ni se modificó DNS/daemon/firewall para solucionarlo.

**RTO parcial con stubs completo hasta login/mapa/CRM autenticado: NO DETERMINADO.** No sumamos fases paralelas ni convertimos tiempos de import/restore en RTO de servicio. Se requiere decisión sobre relay TCP sólo loopback y autenticación local.

## 1. Imagen exacta: producción y fallback

- Producción: contenedor n8n, versión consultada 2.39.8, imagen ARM64, etiqueta existente n8nio/n8n:latest. No se creó ni cambió tag.
- ID producción/local: sha256:b73045abaddb40cb4024e86eea1b1f69093501a7339f685a4cd486b7743d23ae.
- Tamaño imagen observado en producción: 1700311422 bytes.
- Por no existir tag fijo en producción, save se dirigió al ID confirmado, no a una imagen sustituta.
- Pipeline único nice19/ionice3 docker save → gzip -3 → age. Único archivo escrito: /tmp/n8n-2.39.8.tar.gz.age, 0600 UID/GID1000.
- [ABORTADO] Latencia >2x durante 10s. Baseline1.269ms, umbral2.538ms. Se detuvo sólo el job; archivo incompleto conservado de 187585054 bytes. **INVÁLIDO, sin transferencia, SHA de artefacto válido no aplicable.** No repetir ni borrar.
- Fallback aprobado: pull exacto docker.n8n.io/n8nio/n8n:2.39.8 con --platform linux/arm64. Terminó correctamente y el ID coincide exactamente. No docker load desde archive: se usó fallback del registry.
- PC Docker x86_64: ARM64 bajo emulación, afecta estos tiempos. No sustituir por imagen AMD64 de distinto ID.
- DNS previo falló transitoriamente; diagnóstico posterior host/VM resolvió los tres dominios, router con timeouts. No DNS/proxy/hosts/daemon.json modificado.
- No nuevo .age válido de imagen en PC: imagen presente en caché Docker, NO constituye backup offline adicional.

## 2. Ocho configs restauradas en PC

Carpeta aislada: C:\Users\Miguel\Documents\Codex\2026-09-12\hol\restore-configs-20261007\.
ACL restringida a Miguel, SYSTEM y Administrators. Descifradas/configs de test conservadas en claro sólo ahí; no compartir/versionar. Identidad age original sólo usada por age local, no copiada ni mostrada.

| Config | Bytes en claro | Estado |
|---|---:|---|
| nginx-global.conf | 2334 | age OK |
| nginx-vigilateh-gps.conf | 2828 | age OK |
| traccar.xml | 3554 | age OK |
| docker-compose.yml | 2399 | age OK |
| docker-compose.override.yml | 174 | age OK |
| crm-api.env | 290 | age OK |
| n8n-key-config | 56 | age OK |
| wg0.conf | 203 | age OK; no WireGuard iniciado |

[VERIFICADO] XML/YAML/config JSON parseados; usuario/password CRM–Traccar y Evolution–PG15 coherentes, API keys CRM/n8n–Evolution coinciden; instancia vigilateh. Sólo se emitieron booleanos, nunca valores.

Puertos originales: Traccar8082, CRM8090, n8n5678, Evolution8080. Original n8n y CRM en host network: no se reutilizó esa topología peligrosa para el test.

Dependencias externas al inventario: certificados TLS, includes/assets Nginx, postgres-data (sustituido por restore PG16), n8n-data completo, evolution-instances, binarios Traccar/Java, código/migraciones/runtime CRM. No declarar backup completo de esas dependencias.

## 3. Stubs aprobados y aislamiento aplicado

| Pieza | Tratamiento real | Límite |
|---|---|---|
| TLS | Autofirmado localhost, validez2d, clave sólo local | No certifica recuperación del TLS original |
| Nginx | Imagen limpia1.28-alpine, defaults y reglas locales adaptadas | No es paridad1:1; acceso host bloqueado |
| n8n-data | DB SQLite nueva, imports con clave recuperada | Historial/binarios ausentes; no custom nodes recuperados |
| Evolution/sesiones | No levantados | Fuera de alcance |
| Traccar | 6.15.3-alpine, digest verificado al arrancar | Binario obtenido fuera del backup |
| CRM | Copia local source/migraciones y node_modules existentes, Node20-alpine | Harness local, no imagen original recuperada |
| Frontend | build/index.html local montado read-only | Igualdad con frontend de producción NO DETERMINADA |

Traccar digest: sha256:35346b4af46d57adaeff69a548a7d2cb189a2487fe9c24c99044ee7aa104b5df.
Node digest: sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293.
Nginx digest: sha256:a8b39bd9cf0f83869a2162827a0caf6137ddf759d50a171451b335cecc87d236.

n8n: --network none. Stack: Docker network internal=true, IPv6deshabilitado; sólo intento de publish127.0.0.1. Ningún servicio de backend accesible desde Internet.

Copia local Traccar: DB al PG local; forwarding de eventos/posiciones y notificadores desactivados; Firebase/URL/header forwarding retirados. CRM apunta al Traccar local, PG local y Evolution no disponible en loopback puerto1. Configs originales no cambiadas.

Ningún request de prueba dirigido a producción, comando GPS, SMTP o WhatsApp real. No todos los posibles paths/notificadores fueron ensayados; aislamiento es por red y cambios locales.

## 4. Import y servidor n8n: VERIFICADO

- Imagen exacta y versión2.39.8 verificadas dentro del contenedor.
- Exports crudos adaptados a JSON de import CLI: 4 workflows, todos active=false y activeVersionId=null; 1 credencial con data cifrado.
- CLI import:credentials e import:workflow exit0.
- Validación DB: workflows4, activos0, credenciales1, referencias2/matched2.
- encryptionKey del contenedor idéntica a config recuperada; no generación/reemplazo.
- Descifrado interno de credencial validado por export CLI --decrypted capturado **sólo en memoria**, sin contenido impreso ni fichero en claro. No conexión a su DB de producción.
- Readiness/liveness HTTP200; consulta final confirma execution_entity=0 y activos0.
- Variables referenciadas en workflows: EVOLUTION_API_KEY y WHATSAPP_DEFAULT_NUMBER. No provistas al test, intencionalmente; nodos no ejecutados. Funcionamiento de dichas ramas NO DETERMINADO.
- Tipos: code/httpRequest/if/postgres/scheduleTrigger/splitInBatches/webhook, todos n8n-nodes-base. Ausencia absoluta de librerías/binaries auxiliares no probada.
- Runner/diagnósticos/version notifications/templates/license auto-renew desactivados en el harness. No equivalencia operacional con prod.
- Warnings CLI reconocidos por cadena warn:0 en ambos imports; 518 líneas en import credenciales (incluye migraciones locales),2 en workflows. No se imprimió salida cruda.
- Warnings del servidor NO DETERMINADOS: stdout/stderr se descartaron para evitar exposición; no afirmar ausencia de warnings.
- Probe inicial timeout15s bajo emulación; no era evidencia de versión inválida. Probes posteriores dieron HTTP200.

## 5. Tiempos reales medidos

| Etapa | Segundos | Alcance |
|---|---:|---|
| Descifrar/convertir exports n8n | 0.688 | Imagen ya disponible |
| Preparación aislada n8n | 8.015 | Volume, config y verificación versión |
| Import credencial | 161.016 | Incluye migraciones locales |
| Import workflows | 82.359 | Cuatro inactivos |
| Fase import total | 258.953 | Incluye preparación y consultas de validación |
| Validación de descifrado credencial | 88.969 | Captura sólo RAM, ARM64 |
| Último probe readiness/conteos | 9.016 | HTTP200, activos0, ejecuciones0 |
| Configs locales/TLS/copia CRM | 20.484 | Inicio del intento de stack |
| Inicio PG16 | 5.032 | DB nueva |
| Descifrado + pg_restore PG16 | 23.187 | Nuevo restore de este intento |
| Intento stack hasta fallo del harness | 61.031 | NO es RTO a servicio autenticado |

Fases n8n/stack parcialmente paralelas: **NO sumar estos valores como tiempo de pared total**. Descargas, export remoto, esperas de diagnóstico y primer request exitoso autenticado no fueron incluidos en un único cronómetro completado. RTO parcial con stubs final: NO DETERMINADO.

Los14.172sPG16 y1.313sPG15 de FaseB anterior siguen válidos para aquella prueba, no para este intento ni para el stack completo. No reemplazar medición actual por esas cifras.

## 6. Datos y smoke observado

PG16: snapshot00000017-00037AB9-1, 12/12 exactos antes de iniciar apps:

| Tabla | Esperado/restaurado |
|---|---:|
| tc_positions | 1176076 |
| tc_users | 4 |
| tc_devices | 3 |
| tc_events | 3424 |
| tc_crm_clients | 1 |
| tc_crm_client_devices | 2 |
| tc_crm_messages | 1 |
| tc_crm_deals | 1 |
| tc_crm_tickets | 0 |
| tc_crm_reminders | 2 |
| tc_crm_invoices | 2 |
| databasechangelog | 36 |

Desde CRM dentro de la red aislada:
- GET Traccar /api/server:200, versión6.15.3.
- GET CRM /api/crm/health:200, statusok.
- GET frontend Traccar /:200.
- Login local, canvas/mapa con datos, clients autenticado y reportes básicos: **NO probados**. Servir HTML no prueba mapa ni login.

Primer harness falló leyendo lista vacía de bindings. Nginx alternativo con127.0.0.1:45443 también sin binding efectivo y conexión rechazada. Ambos contenedores estaban running y sin categorías fatales de logs inspeccionadas; no se certificó proxy TLS extremo a extremo.

Causa exacta del comportamiento de publish de esta versión Docker Desktop: NO DETERMINADA; hecho observado ligado a esta red internal. No modificar daemon/firewall ni añadir bridge con egreso para forzar acceso.

## 7. Estado local al detenerse

Seis contenedores de test detenidos, **no eliminados**:
- vigilateh-option-a-8f1f5a44
- vigilateh-stack-bd59fc08-pg
- vigilateh-stack-bd59fc08-traccar
- vigilateh-stack-bd59fc08-crm
- vigilateh-stack-bd59fc08-nginx
- vigilateh-stack-bd59fc08-nginx-fixed

Volúmenes/network/configs/imports preservados por instrucción de no borrar. Datos restaurados en claro sólo en almacenamiento local de prueba protegido; no enviar carpeta/configs ni commit. Exit137 de n8n/CRM y143 de Traccar se observaron después de docker stop solicitado; no confundirlos con el resultado del import/health previo. docker stop emitió aviso deprecación --time, no error de restore.

Metadatos auxiliares no sensibles: audit-metadata.json, coherence-metadata.json, n8n-import-metadata.json, n8n-server-metadata.json (intento/probe fallido), n8n-final-runtime-metadata.json (validación posterior), stack-metadata.json (fallo de publish). En carpeta aislada; los archivos import/config de esa carpeta sí pueden contener secretos.

## 8. Remotos y ausencia de VigilaTeh

- Único write producción: /tmp/n8n-2.39.8.tar.gz.age incompleto conservado. Sin cambios nginx/traccar/compose/env, nuevas etiquetas, contenedores de producción o servicios.
- Stagings Paso1/Paso2 y parcial anterior no tocados, sin limpieza.
- Segunda instancia: ausencia de datos VigilaTeh **NO DETERMINADA**, no acceso existente confirmado ni autorización para crear acceso.
- n8n-gastos: histórico inactivo/deshabilitado/no usado por mounts revisados; ausencia absoluta de workflows/datos VigilaTeh **NO DETERMINADA**. No tocado/restaurado.
- Evidencia histórica: docs/AUDIT-CONSOLIDACION-20261007.md. No justificar eliminación con ausencia de referencias parciales.

## 9. Próxima decisión y parada — histórico, supersedido por sección 10

Propuesta pendiente de aprobación: relay TCP/TLS sólo127.0.0.1 en PC, hacia Nginx mediante docker exec en red interna; sin conectar red Docker con egreso. Es un stub adicional, su sobrecarga debe figurar en un nuevo cronómetro RTO parcial con stubs.

Autenticación pendiente: Miguel puede login manual sin compartir contraseña, o autorizar cuenta de prueba exclusivamente en DB restaurada, sin alterar cuentas originales. No se creó cuenta ni se cambió password.

Para completar: reiniciar sólo entorno local preservado, medir un intento completo con cronómetro único y probar login/mapa offline/clients/reportes. No se ejecuta hasta decisiones necesarias.

**PARADA. Sin Fase C, commits, automatización, borrados ni limpieza de producción.**

## 10. Intento nuevo autorizado — smoke interno, cronómetro único

### Alcance y resultado

- [VERIFICADO] Opción B: Nginx API/server 200, Traccar API/server 200, CRM health 200, clients sin cookie 401. Se omitió el relay. No hay acceso publicado al navegador de Windows.
- [VERIFICADO] Nueva ejecución desde backups existentes en E:, iniciada 2026-10-07 23:57:08.794468 UTC (17:57:08.794468 MX). Un único cronómetro monotónico, sin sumar etapas paralelas ni reutilizar mediciones anteriores. La descarga previa exacta de n8n no está incluida: su imagen ya estaba en caché, dependencia externa declarada.
- [VERIFICADO] Identidad n8n local/producción por ID y Traccar por digest igual a sección 1. Se usó n8n 2.39.8 ARM64, no latest ni otra versión. Browser QA: imagen local `sha256:84ef08dc5a3101e1988a458b89ccfee5dd314af24e71b89c3f3d24e7b4197ce5`.
- [VERIFICADO] PG16: los 12/12 conteos de sección 6 coinciden antes de crear la cuenta exclusiva de prueba. Pipe age → pg_restore, sin archivo .dump en claro.
- [VERIFICADO] Cuenta exclusiva creada sólo en la DB restaurada; login POST /api/session 200. El controlador no actualiza cuentas originales ni contraseñas existentes. Se asignaron permisos sólo a la cuenta nueva. La comparación final de huellas de filas originales no llegó a ejecutarse: **NO VERIFICADA** independientemente; no confundir intención/código con prueba final.
- [VERIFICADO] GET /api/crm/health 200; GET /api/crm/clients sin cookie 401 y autenticado 200. Lista autenticada vacía esperada por ser un propietario nuevo; SQL confirma 1 cliente restaurado. **No certifica visualización de ese cliente con la sesión original.**
- [VERIFICADO] GET /api/devices y /api/positions autenticados: 3 dispositivos y 3 posiciones visibles. GET /api/reports/summary autenticado: 200, 1 fila, ventana de 24 h anclada a un fixTime restaurado.
- [VERIFICADO] n8n readiness 200, clave recuperada sin cambios. Cierre READ-ONLY después de detener: copia coherente de SQLite + WAL + SHM; 4 workflows, 0 activos, 1 credencial, 2/2 referencias asociadas, 0 ejecuciones. No se ejecutó ningún workflow. No se repitió la validación de descifrado interno de credencial realizada en el intento histórico.
- [BLOQUEADO] Navegador interno: el probe WebDriver /status devolvió HTTP 500 con cuerpo no JSON antes de la adaptación Host local. Se ajustó sólo el helper QA; después el controlador terminó con `docker exec failed; exit=2; raw output withheld`. No quedó probado que Chrome abriera el frontend, canvas/WebGL ni el mapa. Causa final exacta (timeout/transporte/arranque Chrome): **NO DETERMINADA**. No se instaló relay como fallback adicional.

### Tiempos reales de esta ejecución

| Etapa secuencial | Segundos |
|---|---:|
| Adquisición imagen de navegador QA | 105.593 |
| Descifrado 8 configs y verificación de entradas | 2.610 |
| Configs aisladas, TLS y copia source CRM | 4.078 |
| Arranque PG16 | 6.359 |
| Descifrado/restore PG16 y 12 conteos | 27.219 |
| n8n: arranque/import/readiness | 505.266 |
| Traccar/CRM/Nginx hasta readiness | 148.031 |
| Creación cuenta exclusiva y login | 3.078 |
| Clients/posiciones/reporte autenticados | 3.188 |
| Navegador QA hasta bloqueo (intervalo residual, incluye overhead) | 155.687 |
| **Pared desde inicio hasta bloqueo** | **961.109** |
| **Pared incluyendo detención** | **981.937** |

Imports dentro de la etapa n8n: credencial 142.375 s; workflows 83.703 s. Son sub-etapas incluidas, no se suman de nuevo. El tiempo residual del navegador se deriva del cronómetro y etapas; no es un tiempo de render certificado.

Incidente del controlador local: duplicó declaración XML al generar la config adaptada de Traccar. Se corrigió únicamente esa config local y el generador; se arrancó de nuevo el mismo contenedor Traccar. No es corrupción del backup. El cronómetro continuó e incluye diagnóstico/corrección; no se presenta como benchmark limpio. Ningún error de restore PG o import n8n reportado. Logs crudos de import no se publican; ausencia exhaustiva de warnings **NO DETERMINADA**.

### Stubs y exclusiones explícitas

| Stub/dependencia de prueba | Lo que NO certifica |
|---|---|
| TLS autofirmado local | Recuperación de certificados TLS originales |
| Nginx defaults de imagen + reglas adaptadas | Paridad 1:1 con includes/config de producción |
| n8n DB nueva con exports y clave recuperada | Historial de ejecuciones, binarios, usuarios y resto de n8n-data |
| Evolution no levantado | Sesiones WhatsApp, conexión o envío real |
| Traccar 6.15.3-alpine exacta en caché, fuera del backup | Recuperación offline de binarios/runtime |
| CRM source y node_modules locales | Reconstrucción del artefacto original de producción |
| Frontend build local | Identidad con frontend desplegado y reconstrucción desde backup |
| Estilo de mapa offline, sin cartografía externa | Tiles externos, cartografía; render tampoco se completó |
| Chromium/WebDriver headless interno | Componente de VigilaTeh o acceso interactivo desde Windows |
| Cuenta y permisos exclusivos + configuración de servidor adaptada local | Login de cuentas originales o paridad exacta de configuración |

### Aislamiento y parada

- [VERIFICADO] Red del stack Docker internal=true; n8n network=none. Ningún contenedor con puertos publicados. Sin relay, bridge de egreso, cambios daemon/firewall/hosts/DNS ni conexión SSH en este intento.
- [VERIFICADO] Seis contenedores nuevos detenidos, no eliminados: `vigilateh-rto-51cbfb09-{pg,n8n,traccar,crm,nginx,browser}`. docker stop exit=0; códigos finales 137/143 corresponden a la parada solicitada, no prueban caída espontánea. Volúmenes `vigilateh-rto-51cbfb09-pg-data`, `vigilateh-rto-51cbfb09-n8n-data`, red y fixtures preservados. Contenedores históricos también preservados.
- Metadatos sin secretos: `C:\Users\Miguel\Documents\Codex\2026-09-12\hol\restore-configs-20261007\vigilateh-rto-51cbfb09\rto-result.json` y `final-readonly-result.json`. Carpeta protegida contiene también configs/imports sensibles y copia SQLite: **NO compartir/versionar**. No limpieza por instrucción explícita.
- Producción, stagings, .age incompleto, segunda instancia, n8n-gastos y WireGuard intocados. Ausencia de VigilaTeh en segunda instancia/n8n-gastos sigue NO DETERMINADA.
- **PARADA FINAL. RTO parcial con stubs completo NO DETERMINADO.** Queda mapa/browser y comparación independiente final de cuentas originales. No más intentos, relay, Fase C, commits, limpieza ni automatización sin nueva decisión de Miguel.
