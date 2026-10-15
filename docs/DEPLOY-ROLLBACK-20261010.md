# Despliegue futuro y rollback — 2026-10-10

**Documento operativo; no se ejecutó ningún paso en producción.** Rama `refactor-v2-integral`. El BFF convierte al sidecar en dependencia de toda la API. Requiere ventana supervisada, backup de DB/config y disponibilidad del rollback anterior.

## Precondiciones

- Revisar `REFACTOR-V2-EXTRA.md`, pruebas locales y límites. Resolver o aceptar explícitamente el hallazgo transitivo `braces` antes del despliegue; no aplicar `npm audit fix --force` (propone degradar HPM a 0.2).
- Crear el usuario de servicio `service@vigilateh.local` administrador en Traccar. Generar contraseña en el vault de Miguel y configurar `SERVICE_ADMIN_EMAIL` / `SERVICE_ADMIN_PASSWORD` sin versionarla ni registrarla. Su creación en producción queda pendiente. Ausencia de ambas usa fallback explícito al cliente; configuración inválida falla cerrada.
- Traccar y sidecar solo escuchan en loopback o red privada sin puertos públicos. El acceso directo a Traccar evita el BFF: comprobar binding, firewall y mappings desde otra máquina.
- Configurar `NODE_ENV=production`, HTTPS y `TRUST_PROXY` limitado exclusivamente a las direcciones del proxy confiable (nunca `true` abierto). Cookies HttpOnly/Secure/SameSite=Lax. El host reenviado debe coincidir con Origin.
- Conservar respaldo restaurable de DB y configuraciones, imagen/artefacto previo, secretos en vault. No exponer credenciales de servicio al frontend.

## Orden obligatorio

1. Aplicar migración idempotente `007_session_revocations.sql` en el procedimiento de migraciones del sidecar. Crea epochs y huellas de sesión; no almacena JSESSIONID ni contraseñas. Es aditiva.
2. Publicar **primero el sidecar** con `bff.js` y dependencias del lockfile. Mantener aún la configuración de tráfico anterior. Verificar `/api/health` en 8090 → 200, login explícito → dos cookies, `/api/devices` sin epoch → 401, con sesión/epoch válidos → 200; credencial de servicio y política de comandos contra dispositivo de pruebas.
3. Preparar Nginx: `bff-http.conf` en contexto `http {}`, `bff.conf` dentro del server HTTPS. Sustituir los antiguos locations específicos `/api/*`; mantener el exact match obligatorio `commands-gateway.conf`, que también apunta a 8090. No duplicar `location /`. Revisar rutas para impedir algún bypass por un location antiguo.
4. Ejecutar `nginx -t`; solo si pasa, reload. Si no pasa, no recargar. Nunca cambiar Nginx antes de que el sidecar esté operativo.
5. Publicar el frontend construido con el nuevo observador 401 y botón de revocación. Si los estáticos están servidos por Traccar, actualizar su paquete estático mediante el procedimiento existente.
6. Smoke HTTPS: server/health 200, sin sesión 401, dos navegadores, revocación B → 401/modal/login, A → 200 y WS reconectado ≤60 s, comandos avanzados cliente → 403, recorrido, XLSX abierto y Video sin cámara/mensaje correcto. Si existe cámara real, comprobar playlist y segmentos reales. No ejecutar comandos sobre vehículos operativos como prueba.

## Rollback por fase

- Si falla la migración/readiness del sidecar: detener avance, conservar Nginx anterior; restaurar artefacto/config del sidecar previo. La migración aditiva puede permanecer sin uso; no borrar tablas con datos sin revisión.
- Si falla Nginx/smoke API: restaurar inmediatamente su backup, validar `nginx -t` y recargar. Restaurar también frontend si ya se publicó. Mantener gateway exacto de comandos hacia un sidecar conocido y operativo; el rollback anterior del proxy directo **pierde la revocación BFF**, no representa seguridad equivalente.
- Si falla el sidecar después del cambio: restaurar primero enrutamiento/estáticos del respaldo, luego artefacto del sidecar. No dejar Nginx apuntando a un proceso caído. El BFF no tiene bypass automático de autenticación.
- Comprobar de nuevo health/login/REST/WS y registrar hora, versión, causa y resultado. Una restauración de DB solo se hará con autorización y análisis de los datos creados tras el backup.

La certificación local no sustituye esta comprobación de infraestructura ni la validación de cámara real, HTTPS y Nginx en su host de destino.

## Pre-deploy detenido — 2026-10-10

- Solicitud de despliegue recibida para `refactor-v2-integral`, HEAD `cca28e92`; rama y últimos 15 commits comprobados. Los 13 untracked protegidos permanecen intactos. Puerta de working tree omitida por autorización explícita del operador; no se declara limpio.
- Plan de rollback leído. Orden obligatorio: migraciones → sidecar → verificación → Nginx → frontend → smoke, con aprobación explícita en cada parada.
- E: dispone de 5,275,758,592 bytes libres antes de los respaldos. SSH funciona con `ClearAllForwardings=yes` y `BatchMode=yes`.
- **Puerta de aborto de Fase 0.8 incumplida:** `sudo ss -6 -ltnp sport = :8082` muestra `LISTEN *:8082`, proceso Java PID 2310483. `ss -4` no muestra un listener separado y `net.ipv6.bindv6only = 0`. El listener es wildcard IPv6 con compatibilidad IPv4, no el loopback requerido `127.0.0.1:8082`. No se comprobó accesibilidad desde Internet; el binding por sí mismo incumple el requisito.
- Se detuvo la ejecución al confirmar este guard. No se crearon backups de esta corrida, no se solicitaron ni leyeron credenciales, no se creó el usuario de servicio, no se modificó `.env`, no se aplicaron migraciones ni se cambiaron servicios, Nginx o frontend. Sin push.
- Inventario de lectura previo a la parada: imagen actual `vigilateh-whatsapp-crm-api:latest`, ID `61ac1d6f1ef2`; web actual 14 MiB y directorio sidecar 1 MiB según `du -sm`; base Traccar 367,189,015 bytes según `pg_database_size` (no representa el tamaño de un dump comprimido).
- Para reanudar: corregir el binding con respaldo previo de configuración y ventana supervisada; verificar `127.0.0.1:8082`, disponibilidad de Traccar y acceso HTTPS. Después repetir Fase 0 y completar todos sus respaldos y prerrequisitos antes de Parada 0. La corrección del binding no se ejecutó durante esta corrida.

## Vulnerabilidades npm aceptadas (2026-10-10)

Decisión explícita del operador en el prompt de despliegue: aceptar la deuda para este despliegue, sin aplicar parches en esta corrida. Esta aceptación no resuelve ni omite la puerta de aborto del binding.

- `brace-expansion`: FIX recomendado, postergado a fase separada.
- `dompurify`: FIX recomendado, postergado a fase separada.
- `uuid` (exceljs): ACEPTADO; el mecanismo vulnerable no es alcanzado desde el uso actual identificado.
- `braces`/HPM: MONITOREAR upstream; filtro fijo, sin explotación conocida en el uso auditado.

## Auto-piloto detenido con rollback de binding — 2026-10-10

El nuevo procedimiento autoriza el avance automático y la corrección del binding; sustituye las aprobaciones por fase del procedimiento anterior. Conserva pausas humanas para credenciales y edición HTTPS, y exige detenerse después de cualquier guarda fallida con rollback.

- Rama y HEAD verificados de nuevo: `refactor-v2-integral`, `cca28e92`. No commits ni push. Los untracked protegidos no se modificaron.
- Backups: `E:\VigilaTeh-backups\deploy-20261010-1521\`. Cada archivo de respaldo tiene SHA-256 en archivo adyacente; el log contiene tamaños y hashes. Dump Traccar: 46,311,563 bytes, cabecera `PGDMP`, SHA-256 `3090f27a3f8057def46c27f46be5fad07c55427f4a3bf491515e26b6a9ff5a8c`.
- Evolution: el comando con `-U postgres` falló porque ese rol no existe; el respaldo se completó usando `POSTGRES_USER` configurado dentro del contenedor, sin mostrar credenciales. Dump SQL: 644,601 bytes.
- Otros respaldos: frontend 5,898,105 bytes; sidecar 18,500 bytes; configuración Nginx 2,828 + 2,334 bytes; configuración Traccar 3,554 bytes; bundle 61,419,856 bytes, `git bundle verify` correcto. Imagen anterior `61ac1d6f1ef2` registrada. Espacio E: 5,161,435,136 bytes tras los respaldos principales.
- Captura real de Chrome: `prod-antes-login.png` dentro del directorio de backups; HTTPS respondió 200. Captura de mapa autenticado pendiente de credenciales; no se creó una sesión admin.
- Las tres referencias a `:8082` encontradas en configuraciones activas usan `127.0.0.1`. Backup remoto previo al cambio: `/tmp/deploy-backup-binding-20261010-1521/traccar.xml.bak`; evidencia previa `ss-before.txt` en ese directorio.
- **Intento de Fase 0.8bis:** XML validado con una única entrada `web.address=127.0.0.1`; reinicio registrado a las `2026-10-10T21:29:28Z`. Después de la espera de readiness, la guarda del listener falló: no apareció el binding requerido `127.0.0.1:8082`.
- **Rollback ejecutado:** restauración del XML previo y segundo reinicio. Traccar quedó `active`, listener original `*:8082` (Java PID 3034215). Comprobaciones posteriores: API local 200, API HTTPS 200, frontend HTTPS 200, sidecar `/api/crm/health` 200.
- Ejecución detenida por la guarda fallida. No se crearon usuarios ni se leyó/modificó `.env`; sin migraciones, sidecar nuevo, cambios Nginx o frontend. Los respaldos permanecen disponibles. La exposición por wildcard sigue siendo un pendiente; no se atribuye todavía una causa al hecho de que el cambio no produjera el listener esperado.
- Próximo paso requiere intervención humana según el procedimiento: diagnosticar la configuración efectiva del listener y su arranque antes de otro intento autorizado. El deploy no se considera ejecutado ni exitoso.

## Reintento autorizado con polling — 2026-10-10

- Backup fresco remoto: `/tmp/deploy-backup-binding-20261010-220329/traccar.xml.bak`; SHA-256 `033efe5d71e50f653e1d140f10767fc8bd07828e9858d442d1c47e79b3a86e10`. `ss-before.txt` confirma listener original `*:8082`, Java PID 3034215.
- Único cambio aplicado: insertar en línea 60 `<entry key="web.address">127.0.0.1</entry>` antes de `</properties>`. XML validado; una sola entrada `web.address`; `web.port=8082` permanece en línea 12. Inicio del reinicio: `2026-10-10T22:03:30Z`.
- Evidencia nueva: el log registra a las `22:03:41` `Started oejs.ServerConnector ... {localhost:8082}` (~11 segundos desde el reinicio). `ss -6` y `ss` muestran exclusivamente `[::ffff:127.0.0.1]:8082`, PID 3036007; `ss -4` no muestra listener. El socket está ligado a loopback IPv4 representado en IPv6, sin wildcard local durante esa observación. API local, API HTTPS, frontend y salud CRM respondieron 200; los cuatro contenedores permanecieron Up.
- La guarda R3 exigida consulta exclusivamente `ss -4` y por ello produjo un falso negativo ante este socket IPv4-mapped, aunque R4 permite expresamente esa representación. Se completaron las 30 iteraciones de 3 segundos (91.0 segundos medidos incluyendo ejecución de comandos) y se ejecutó el rollback automático, sin omitir la parada solicitada.
- Rollback: XML original restaurado, Traccar `active`, Java PID 3036269, listener original wildcard `*:8082`; cuatro endpoints vuelven a responder 200. Acceso externo desde celular: pendiente, no realizado antes del rollback. El binding corregido NO permanece aplicado y el deploy sigue detenido.
- Evidencia local: `E:\VigilaTeh-backups\deploy-20261010-1521\binding-retry-log.txt`, `binding-retry-mapped-observation.txt`, `binding-retry-after-rollback.txt` y `deploy-log.txt`. Sin migraciones ni despliegues adicionales; sin commits ni push.
- Para un siguiente intento, la guarda deberá validar la dirección local del socket y aceptar tanto `127.0.0.1:8082` como `[::ffff:127.0.0.1]:8082`, rechazando wildcard IPv4/IPv6. No se modificó ni reintentó esa guarda en esta corrida; se requiere resolver esta discrepancia del procedimiento antes de avanzar.

## Reintento 3 — binding corregido, pendiente prueba externa — 2026-10-10

- Autorización recibida para aceptar loopback IPv4 puro o IPv4-mapped, polling hasta 120 segundos y rechazar wildcards. Se reutilizaron los respaldos existentes, sin repetir los backups completos.
- Backup fresco de configuración: `/tmp/deploy-backup-binding-20261010-222102/traccar.xml.bak`; SHA-256 `033efe5d71e50f653e1d140f10767fc8bd07828e9858d442d1c47e79b3a86e10`. Estado previo: wildcard `*:8082`, Java PID 3036269.
- Único cambio: insertar en línea 60 `<entry key="web.address">127.0.0.1</entry>`; `web.port=8082` conserva línea 12. Reinicio iniciado `2026-10-10T22:21:03Z`.
- Guarda corregida: se analiza la columna de dirección LOCAL de `ss` y se normaliza IPv4-mapped con `ipaddress`; se acepta únicamente `127.0.0.1` en puerto 8082 y se rechaza cualquier otro listener local. No se confunde el peer wildcard `*:*` con el binding local. Confirmación en 9.4 segundos.
- Listener confirmado: `[::ffff:127.0.0.1]:8082`, Java PID 3036773. `ss -4` sin listener; `ss -6` y `ss` muestran solo ese loopback, sin wildcard local.
- Comprobaciones tras el cambio: API local 200, API HTTPS 200, frontend HTTPS 200, sidecar `/api/crm/health` 200. Contenedores `vigilateh-whatsapp-crm-api-1`, `evolution-api`, `n8n`, `evolution-postgres`: todos Up.
- El fix permanece aplicado; no hubo rollback en este intento. Evidencia completa: `E:\VigilaTeh-backups\deploy-20261010-1521\binding-retry3-log.txt` y `deploy-log.txt`.
- **Pausa humana vigente:** Miguel debe probar desde datos móviles `http://163.192.155.192:8082/api/server` y confirmar bloqueado/aún accesible. No se afirma todavía validación externa. Después de resultado bloqueado, solicitar y esperar `continúa` antes del resto del deploy, conforme al último procedimiento. No se solicitaron credenciales ni se avanzó a Fase 0.4; sin migraciones, deploy de sidecar, Nginx o frontend, commits ni push.

### Confirmación del operador y continuación

Miguel confirmó desde datos móviles que el acceso externo a 8082 está bloqueado (timeout o conexión rechazada) y posteriormente respondió `continúa`. Fase 0.8bis validada con la comprobación externa reportada por el operador. Se retoma Fase 0.4, reutilizando los backups existentes. Nueva pausa humana obligatoria: crear el archivo local de credenciales admin y esperar confirmación `listo` antes de leerlo. La confirmación de avance no sustituye esa entrega de credenciales. Sin nuevos cambios en producción en este paso.

## Continuación del deploy — Fase 2 detenida con rollback — 2026-10-10

**Deploy completo exitoso: NO.** Se completaron Fase 0 y las migraciones de Fase 1; el nuevo sidecar no pasó readiness. Se restauraron código e imagen previos y se detuvo el avance. Nginx y frontend no se desplegaron.

### Fase 0 completada

- Tras `listo`, las credenciales admin se leyeron desde el archivo local con soporte de BOM UTF-8 de PowerShell, sin imprimir valores. Login admin verificado; usuario `service@vigilateh.local` creado, ID 15, administrador; contraseña aleatoria de 32 caracteres y login de servicio verificados.
- Credencial de servicio guardada en `/opt/vigilateh-whatsapp/crm-api/.env`, modo `0600`. Backup previo del entorno en `/tmp/deploy-env-backup-20261010-222702/crm.env.bak`, directorio `0700` y archivo `0600`. No se imprimieron contraseñas ni cookies. El archivo local `traccar-admin.env` fue eliminado y su ausencia comprobada; sesiones de validación cerradas.
- Captura autenticada previa al deploy completada: `E:\VigilaTeh-backups\deploy-20261010-1521\prod-antes-mapa.png`; login ya estaba capturado.
- Evolution verificado: clave no vacía, URL `http://127.0.0.1:8080`, instancia `vigilateh`. Se agregaron únicamente variables ausentes: `NODE_ENV=production`, `TRUST_PROXY=127.0.0.1`, `DRY_RUN=false`, `PUBLIC_ORIGIN=https://vigilateh.duckdns.org`; valores esperados comprobados.
- La definición efectiva de `crm-api` está en `docker-compose.override.yml`, junto con `docker-compose.yml`; utiliza red `host` y `TRACCAR_URL=http://127.0.0.1:8082`. La consulta inicial con solo el YAML base no encontró el servicio; se corrigió la inspección usando ambos archivos efectivos antes del deploy.
- Deuda npm aceptada conforme al procedimiento; no se aplicaron parches ni cambios de dependencias.

### Fase 1 completada, permanece aplicada

- CRM antiguo: 1 cliente, dentro del umbral autorizado. Las siete tablas `tc_crm_*` se exportaron con cabeceras a `crm-pre-drop-csv/` dentro del directorio de backups antes de eliminarlas; tamaños y hashes en `deploy-log.txt`. Se conserva además el dump completo previo.
- Aplicadas con `psql -v ON_ERROR_STOP=1`: `003_billing.sql`, `004_command_history.sql`, `005_drop_crm.sql`, **`006_user_access.sql`** (nombre real del repositorio), `007_session_revocations.sql`, `008_mirror_accounts.sql`. Cada SQL contiene su propia transacción. Logs individuales y SHA-256 en el backup local.
- Verificación: 6 planes; 0 tablas CRM; presentes las 14 tablas esperadas: billing (3), command history, login audit, user device access, user access policy, session registry, session revocations, BFF sessions y mirror (tokens, devices, groups, access log).
- La primera comprobación auxiliar esperaba incorrectamente `tc_mirror_accounts`, nombre que el SQL no crea. Se corrigió la comprobación contra `008_mirror_accounts.sql` y se repitió solo la consulta; no se repitieron migraciones ni se restauró DB por ese error del verificador.

### Fase 2 fallida y rollback completado

- Solo se subieron archivos necesarios para Docker y migraciones, sin `.env`, `.env.local`, `node_modules` ni pruebas locales. Backup del código/config vigente: `/opt/vigilateh-whatsapp/crm-api.bak-20261010-222956`; backup de ambos YAML: `/tmp/deploy-compose-backup-20261010-222956/`.
- Imagen anterior preservada como `vigilateh-crm-rollback:20261010-222956`, ID completo `sha256:61ac1d6f1ef2a2bd91748c9d351d4cee77f997a594d3e2b2ac32d17d6f7139f9`.
- Build del nuevo sidecar correcto. Se reemplazó únicamente `crm-api` con `docker compose up -d --no-deps crm-api`; Evolution, n8n y Evolution Postgres no se recrearon. `/api/health` devolvió `000` (sin respuesta HTTP); la guarda falló y activó rollback.
- Se restauraron código y **la imagen anterior**, recreando solo `crm-api`. El código fallido se conserva en `/opt/vigilateh-whatsapp/crm-api.failed-20261010-222956`. Imagen restaurada comprobada contra el ID anterior; contenedor `running`, `RestartCount=0`; salud CRM 200.
- Diagnóstico de lectura posterior identifica un bloqueo real: el pool usa el rol PostgreSQL `traccar`; las tablas nuevas se crearon con owner `postgres`. `has_table_privilege` devuelve false para SELECT/DELETE/INSERT en `tc_login_audit`, `tc_bff_sessions`, `tc_billing_plans`, `tc_mirror_tokens`. En `tc_users`, owner `traccar`, devuelve true. El nuevo `server.js` ejecuta DELETE en `tc_login_audit` y `tc_bff_sessions` antes de escuchar HTTP; esos permisos ausentes impiden ese arranque. No se aplicaron GRANT ni cambios de owner después de la parada.
- No se conservó la salida de arranque del contenedor nuevo antes de su retirada por rollback; la causa anterior se sustenta en los privilegios consultados y las operaciones de arranque del código, no en una excepción de startup capturada. Build log privado: `/tmp/deploy-compose-backup-20261010-222956/build.log`.
- Comprobaciones posteriores: API Traccar local 200; API HTTPS 200; frontend HTTPS 200; salud CRM 200. Binding sigue exclusivamente `[::ffff:127.0.0.1]:8082`, PID 3036773. Cuatro contenedores Up.
- **Límite del rollback:** las migraciones, incluida la eliminación del CRM antiguo, permanecen aplicadas. Restaurar el sidecar no restaura esas tablas; no se certifican las funciones del CRM antiguo con el frontend previo. Una restauración de DB requiere evaluación de los datos posteriores al backup y autorización; no se ejecutó automáticamente.
- Evidencia: `deploy-log.txt`, `sidecar-deploy-log.txt`, `sidecar-post-rollback-diagnostic.txt`, exports CSV y logs de migración en `E:\VigilaTeh-backups\deploy-20261010-1521\`. Sin commits ni push.
- Siguiente intervención: revisar y autorizar permisos/propiedad de las tablas y secuencias nuevas para el rol `traccar`, verificar acceso antes del nuevo arranque y reintentar Fase 2. Hasta entonces no avanzar a Nginx ni frontend. El usuario de servicio y las variables de entorno permanecen configurados.

## Recovery de permisos y sidecar completado; pausa Nginx — 2026-10-10 (México)

Autorización explícita recibida mediante el procedimiento PA2.1–PA2.9, con pausa humana obligatoria en F3.4. Las rutas remotas llevan fecha UTC 2026-10-11; corresponden a la noche local del 2026-10-10.

- Rol efectivo de la DB comprobado: `traccar`. Antes del cambio, las 14 tablas de la nueva funcionalidad y las 9 secuencias consultadas eran de `postgres`. Sidecar anterior comprobado Up y salud CRM 200.
- Respaldo de owners y ACLs: `/tmp/deploy-permissions-backup-20261011-023453/owners-acls-before.txt` (archivo 0600, directorio 0700). No se repitió el dump completo existente.
- En una transacción con `ON_ERROR_STOP`: owner de las 11 tablas enumeradas en PA2.3 y de las 9 secuencias enumeradas en PA2.4 cambiado a `traccar`; se aplicaron los GRANT ALL sobre tablas, secuencias y esquema public expresamente autorizados en PA2.5. Las tres tablas auxiliares `tc_user_device_access`, `tc_user_access_policy`, `tc_session_registry` conservan owner `postgres` y reciben los grants.
- Prueba real `SET LOCAL ROLE traccar`: lectura de planes (6), tokens espejo (0), INSERT y DELETE de una revocación sin error. La prueba de escritura se hizo con SAVEPOINT y se revirtió antes de COMMIT, preservando cualquier revocación existente; no se borró persistentemente el epoch del usuario 1 ni de otro usuario. Cambios de ownership y grants sí quedaron confirmados.
- Recovery sidecar: código/config anterior respaldado en `/opt/vigilateh-whatsapp/crm-api.bak-20261011-023520`; ambos YAML y logs en `/tmp/deploy-compose-backup-20261011-023520`. Imagen anterior preservada como `vigilateh-crm-rollback:20261011-023520`.
- Se subieron solo archivos del Dockerfile y migraciones, excluyendo secretos y node_modules; build correcto. Reemplazo solo de `crm-api` con `--no-deps`; IDs de Evolution/n8n/Postgres permanecen iguales. Polling de readiness correcto en 3.0 segundos.
- Nueva imagen activa: `sha256:16889ea0a3979606146ce0bbd6614715d3cf8fce9a6922491e199a223d4e2d6c`. Guardas: `/api/health` 200, `/api/crm/health` 200, `/api/devices` anónimo 401, `/api/admin/whatsapp/status` anónimo 401. Log de arranque sin líneas error/fail; preservado con permisos 0600. Fase 2 recovery exitosa, sin rollback en este intento.
- Fase 3 preparada: backup `/tmp/nginx-backup-20261011-023646/` contiene configuración principal, server original y conf.d completo. Se guardó también el path en `/tmp/nginx-backup-dir.txt`.
- Adaptación necesaria del procedimiento: `bff-http.conf` es válido en contexto http y se colocó en conf.d. Los bloques location no son válidos directamente en conf.d (incluido desde http); por ello los snippets están en `/etc/nginx/snippets/vigilateh/bff-api.conf` y `commands-gateway.conf`. El snippet API excluye el `location /` de la plantilla, para conservar el frontend actual sin duplicarlo.
- Se preparó un candidato completo y su diff, sin aplicarlos: `/tmp/nginx-backup-20261011-023646/vigilateh-gps.conf.prepared`, `vigilateh-gps.diff`. Copias locales en el backup E:. Mantiene TLS, frontend, gastos y bench-osmand; retira el location CRM antiguo y añade los dos includes tanto al server HTTPS como al HTTP por IP que también proxyfía a Traccar. El segundo server debe pasar por BFF para evitar bypass mediante IP pública.
- `nginx -t` pasa tanto con la configuración actual como con el candidato en un main temporal. **No se editó el server activo ni se recargó Nginx.** Los cambios de tráfico siguen pendientes de Miguel en F3.4; frontend y smoke final no se ejecutaron.
- Evidencia local: `permissions-recovery-log.txt`, `sidecar-deploy-log.txt`, `nginx-prepare-log.txt`, `nginx-preparation.json`, candidato/diff y `deploy-log.txt` en `E:\VigilaTeh-backups\deploy-20261010-1521\`. Sin commits ni push; untracked protegidos intactos.

## Deploy ejecutado — F3.4bis y frontend; detenido por Cobro 503 — 2026-10-10 (México)

**Deploy completo exitoso: NO.** La autorización posterior sustituyó la edición manual de Nginx por el swap del candidato preparado. Fase 3 pasó; Fase 4 pasó lint, build y guardas HTTP y se publicó. La inspección visual de Fase 5 detectó un fallo funcional real de Cobro; se restauró el frontend y se detuvo el avance. Esta sección sustituye el estado de pausa Nginx anterior, conservando el historial.

### Fase 3: completada, permanece aplicada

- Se imprimió el diff completo para el operador y se volvió a comparar candidato contra el server actual en producción antes del swap. Únicos cambios: dos includes en el primer server HTTP por IP; dos includes en el server HTTPS; retirada del bloque antiguo `location ^~ /api/crm/`. TLS, `location /`, `/gastos/` y `/bench-osmand/` conservados. Snippets `bff-api.conf` y `commands-gateway.conf` comprobados existentes y no vacíos.
- Candidato subido a `/tmp/vigilateh-gps.conf.prepared`; hashes del original y candidato comprobados. Backup fresco exacto: `/tmp/vigilateh-gps.conf.pre-swap-20261011-024522.bak`. Archivo activo reemplazado con owner root:root y modo 0644; `nginx -t` correcto, reload correcto, servicio active.
- Guarda desde Windows: server 200, health 200, devices 401, CRM 401, web 200. Por IP pública: server 200 y devices 401, verificando también ausencia de bypass anónimo mediante ese server. Fase 3 OK registrada a `2026-10-11T02:45:24Z`.
- Evidencia: `vigilateh-gps.diff`, `vigilateh-gps.conf.prepared`, `nginx-swap-log.txt`, `nginx-swap-state.json`, `nginx-local-smoke.json` en el directorio local de backups.

### Fase 4: publicada y posteriormente revertida

- Rama `refactor-v2-integral`, commit `cca28e92`. Primer `npm ci` encontró EPERM por el módulo nativo bloqueado por el Vite local. Se verificó el proceso exacto del repositorio y se detuvo solo ese Vite; segundo `npm ci`, lint con cero warnings y build pasaron. Sin modificaciones de dependencias. Vite local reiniciado oculto y `http://127.0.0.1:3001/` comprobado 200.
- Artefacto: 467 archivos, 12,335,689 bytes; manifiesto SHA-256 en `frontend-artifact-manifest.json`. Staging validado y rsync revisado mediante dry run antes de aplicar, conservando owner 984:984.
- Backup previo: `/opt/traccar/web.bak-20261011-025149`. Log remoto de cambios: `/tmp/web-deploy-20261011-025149.log`. Web, `/api/server` y salud sidecar respondieron 200 tras publicar, a `2026-10-11T02:51:48Z`.
- Espacio E: comprobado en 5,160,857,600 bytes libres; no se cruzó el umbral de 5,000,000,000 bytes, no se ejecutó prune ni se tocaron contenedores openintel.

### Fase 5: fallo funcional confirmado y rollback

- Smoke anónimo: web 200, CRM 401, billing 401, devices 401, server 200, WhatsApp 401. Login autenticado de servicio 200; dispositivos, planes y estado WhatsApp 200. Cookie epoch Secure, HttpOnly, SameSite=Lax comprobada sin exponer valores. WhatsApp devuelve estado real `open` y Evolution accesible.
- Chrome instalado, ejecutado mediante Playwright: mapa con tiles, ayuda buscando `cortar motor`, pantalla de WhatsApp y pantalla Cobro capturados. Cero excepciones `pageerror`; esto NO acredita que todas las peticiones HTTP funcionen. La primera comprobación auxiliar de UI solo verificó render y ausencia de excepciones; la revisión visual posterior detectó explícitamente el error 503 de Cobro. El resultado previo `authenticated-ui-smoke.json` debe interpretarse con esta limitación y queda invalidado como certificación funcional de Cobro.
- Diagnóstico autenticado posterior: `/api/billing/plans` 200; `/api/billing/kpis` y `/api/billing/clients` 503, ambos con `Service account not configured`. Causa en `deploy/crm-api/api.js:160`: `service(req)` acepta `config.serviceToken` o el fallback `allowSessionAdminActions`; no emplea `serviceAdminEmail/serviceAdminPassword`. Los handlers de KPIs y clientes lo invocan para consultar usuarios en Traccar. La sesión de servicio configurada y calentada por `command-service.js` no satisface ese helper de Cobro. No se cambió el código, no se habilitó el fallback ni se crearon tokens después de la parada.
- Rollback del frontend ejecutado desde el backup exacto `/opt/traccar/web.bak-20261011-025149`, sin wildcard. Los 526 archivos restaurados se compararon por nombre y SHA-256 contra el backup. Guardas posteriores: web 200, server 200, salud sidecar 200, devices anónimo 401, Nginx sintaxis correcta y servicio active.
- Nginx/BFF y el sidecar nuevo permanecen activos y sanos; no hubo caída del sidecar que activara rollback de Nginx. Las migraciones y permisos permanecen aplicados. **Límite:** restaurar el frontend no restaura tablas CRM eliminadas; no se certifica la compatibilidad del CRM antiguo. Se conserva dump completo y exports previos; no se restauró DB ni se modificaron datos de clientes.
- Cuenta de servicio sin dispositivos asignados: la captura del mapa acredita tiles y render, NO marcadores ni apariencia. Prueba de cuentas espejo detenida antes de crear enlace por ausencia de dispositivo; no se asignaron permisos ni se creó un vehículo de prueba. `prod-espejo.png` pendiente.
- Capturas en `docs/screenshots/deploy-prod/`: `prod-mapa.png`, `prod-ayuda.png`, `prod-ajustes-whatsapp.png`, `prod-cobro.png`. Corresponden al candidato antes del rollback; la última documenta el fallo, no un resultado exitoso. Sesiones de prueba cerradas; sin QR, mensajes WhatsApp ni comandos enviados.
- Evidencia adicional local: `billing-failure-diagnostic.json`, `frontend-rollback-smoke-failure.json`, `frontend-deploy-log.txt`, `frontend-deploy-state.json`, `authenticated-backend-smoke.json`, `authenticated-ui-smoke.json`, y log acumulado `deploy-log.txt` bajo `E:\VigilaTeh-backups\deploy-20261010-1521\`.

### Estado de parada y pendientes

- Fases 0, 1, 2 y 3 aplicadas; Fase 4 revertida tras fallo en Fase 5; Fase 5 no aprobada y cierre exitoso Fase 6 no declarado. Sin commits ni push. Los 13 untracked protegidos permanecen intactos; working tree sucio, puerta omitida por autorización explícita del operador.
- Próxima intervención: corregir la autenticación del helper de Cobro, verificar KPIs/clientes autenticados y ausencia de alertas HTTP en UI antes de una nueva publicación. No se ejecutó esa corrección automáticamente después del fallo, conforme a la regla de rollback y parada.
- Validación manual con cuenta real de Miguel pendiente: vehículos, apariencia, espejo con recarga/revocación, comandos cancelados sin enviar, Reportes, Replay, Cobro y Video. Pendientes separados ya conocidos: contenido ayuda, parches npm aceptados, notificaciones WhatsApp reales y altitud VL110C/firmware.

## SA1 — diagnóstico confirmado; PARADA SA

- Se ejecutaron únicamente SA1.1–SA1.7 del procedimiento recibido; se respeta su instrucción final de detenerse en PARADA SA. Sin correcciones, builds, recreación de contenedores ni republicación. Nginx/BFF siguen activos y el frontend conserva el rollback previo.
- Excepción exacta: `deploy/crm-api/api.js:166`, dentro de `service(req)` (líneas 161–167). Este helper solo acepta `config.serviceToken` o `config.allowSessionAdminActions` con usuario administrador. En `server.js:43–47`, esas opciones leen `TRACCAR_SERVICE_TOKEN` y `ALLOW_SESSION_ADMIN_ACTIONS`; las credenciales `SERVICE_ADMIN_EMAIL/PASSWORD` se cargan por separado y el helper de Cobro no las usa.
- Contenedor real descubierto por label Compose: `vigilateh-whatsapp-crm-api-1`. `SERVICE_ADMIN_EMAIL`, `SERVICE_ADMIN_PASSWORD`, `TRACCAR_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`, `EVOLUTION_URL` presentes; valores redactados en el reporte. `TRACCAR_SERVICE_TOKEN` ausente y fallback administrativo no habilitado. Credenciales del contenedor iguales a las del `.env` en disco.
- Servicio definido en `docker-compose.override.yml`, no en el YAML base: build `/opt/vigilateh-whatsapp/crm-api`, restart `unless-stopped`, network_mode `host`, env_file `/opt/vigilateh-whatsapp/crm-api/.env`. Sin bloque `environment` que sobreescriba las variables.
- `.env` owner 0:0 (root:root), modo 0600. Contenedor con usuario por defecto root; identidad efectiva UID 0/GID 0. No hay discrepancia de permisos ni evidencia de variables omitidas por Docker.
- Login directo de cuenta de servicio contra `http://127.0.0.1:8082/api/session`: **200**; sesión de prueba cerrada con DELETE **204**. Credenciales y cookies mantenidas en memoria, sin imprimirlas. Hashes de `api.js`, `server.js`, `command-service.js` en disco de producción coinciden con los archivos locales.
- Diagnóstico: fallo de integración del helper de Cobro, similar al caso B, pero NO por nombres de variables mal escritos. Las credenciales están bien cargadas y funcionan; renombrarlas, resetear contraseña o recrear el mismo contenedor no cambia la lógica del helper. Próxima corrección propuesta: usar autenticación de servicio con esas credenciales también para las operaciones de Cobro, conservando la autorización admin; verificar KPIs y clientes autenticados antes de republicar. No se habilitó el fallback ni se generó token como atajo.
- Evidencia redactada: `E:\VigilaTeh-backups\deploy-20261010-1521\service-account-sa1-diagnostic.json` y `deploy-log.txt`. Sin commits ni push.

## SA2 — detenido al generar Bearer: HTTP 415

- Autorizada Opción A mediante el nuevo procedimiento: generar Bearer para la cuenta de servicio y configurar `TRACCAR_SERVICE_TOKEN`, sin habilitar `ALLOW_SESSION_ADMIN_ACTIONS`, con parada antes de republicar frontend.
- Inicio registrado: `2026-10-11T03:29:45Z`. Login directo de servicio contra Traccar: **200**. POST `/api/session/token` con `Content-Type: application/json` y cuerpo `{}`, como prescribe SA2.1: **415 Unsupported Media Type**. La solicitud fue rechazada por su tipo de contenido; no es un fallo de las credenciales. No se expuso el cuerpo de respuesta ni valores sensibles.
- Guarda de SA2.1 fallida: no se obtuvo Bearer. Se respetó la instrucción «Si el Bearer no se puede generar → DETENERSE y reportar». No se intentó otra variante de la solicitud tras este rechazo. Se ejecutó el cierre de la sesión temporal en el bloque finally; no se creó cookie jar en disco ni `/tmp/bearer.txt`.
- No se editó `.env`, no se creó un backup nuevo porque no hubo cambio de configuración, no se recreó sidecar y no se tocó Nginx/BFF ni frontend. SA2.2–SA2.8 y F4bis/F5bis no ejecutadas. El frontend conserva el rollback anterior.
- Próximo paso: ajustar el procedimiento al tipo de contenido que acepta el endpoint de tokens de Traccar antes de otro intento; el POST JSON actual no es compatible. No se declara resuelto Cobro ni deploy exitoso.
- Evidencia: `E:\VigilaTeh-backups\deploy-20261010-1521\service-token-sa2-result.json` y `deploy-log.txt`. Un primer error del script auxiliar por colisión de nombre con el módulo de cookies se corrigió antes del intento HTTP; ocurrió antes del login y sin mutaciones de producción. Sin commits ni push.

## SA2r — Bearer configurado y Cobro autenticado 200; PARADA SA2r

- Inicio `2026-10-11T03:46:33Z`, fix finalizado `03:46:47Z` (UTC). Se verificó primero el endpoint real del JAR instalado, sin cambiar código. OPTIONS autenticado respondió 200, `Allow: POST,OPTIONS`, `Content-Type: text/plain`, Content-Length 13. Cabeceras completas sin cookies en `token-endpoint-metadata.json`.
- `javap -p -v` ejecutado correctamente sobre `tracker-server.jar`: `public java.lang.String requestToken(java.util.Date)`; anotaciones `@Path("token")`, `@POST`, parámetro `@FormParam("expiration")`. La clase tiene `@Path("session")`, `@Consumes("application/x-www-form-urlencoded")`, `@Produces("application/json")`. Esto confirma por qué el JSON anterior recibió 415.
- Login de servicio 200. Intento 1, POST sin Content-Type ni body: **400**. Intento 2, POST con `application/x-www-form-urlencoded` y cuerpo vacío: **200**. Intento 3 no necesario. Cuerpos retenidos en memoria y no impresos, pues la respuesta exitosa contiene el Bearer; el token recibido es de 187 caracteres. Se admite respuesta string JSON, objeto token o cadena cruda validada posteriormente contra la API.
- Sesión temporal cerrada (204). Token probado después del logout contra `/api/users` de Traccar con Authorization Bearer: **200**. No se muestran token, usuarios ni cookies. Respaldo previo del entorno: `/tmp/service-token-backup-20261011-034633/crm.env.bak`, directorio 0700, archivo 0600, sin el nuevo token.
- Se agregó una sola entrada `TRACCAR_SERVICE_TOKEN` al `.env`, root:root 0600. Se recreó únicamente `crm-api` mediante Compose con `--no-deps`; no se reconstruyó imagen ni se modificó código. Salud lista en 2.0 segundos. Variable presente exactamente una vez en el contenedor y valor igual al del `.env`; IDs del resto de contenedores sin cambios. Cero líneas error/fail/fatal en las últimas 40 líneas de arranque.
- Guardas: KPIs HTTPS sin sesión **401**; KPIs internos con solo Bearer **401**, permitido por el procedimiento porque el BFF exige sesión. Se añadió una comprobación más fuerte con sesión real por HTTPS: planes **200**, KPIs **200**, clientes **200**, sin `Service account not configured`; sesión de prueba cerrada. El 503 de Cobro queda resuelto a nivel API, sin certificar todavía la UI nueva.
- Bearer conservado únicamente en `.env` y memoria del contenedor; no se creó `/tmp/bearer.txt` ni archivo local con token. `ALLOW_SESSION_ADMIN_ACTIONS` no habilitado. Nginx y frontend no tocados; frontend permanece restaurado. Sin commits ni push.
- Evidencia redactada: `service-token-sa2r-result.json`, `token-endpoint-metadata.json`, `billing-sa2r-authenticated-smoke.json` y `deploy-log.txt` en `E:\VigilaTeh-backups\deploy-20261010-1521\`. Se conserva el diagnóstico anterior del fallo por separado.
- **PARADA SA2r respetada:** no se inicia F4bis ni F5bis. Pendiente republicar frontend y validar UI completa con cuenta real de Miguel en una continuación autorizada.

## F4bis publicada y F5bis automático aprobado — pendiente respuesta de Miguel

- Autorización recibida para republicar frontend, smoke completo y validación funcional con Miguel antes del cierre. Commit conserva `cca28e92`, rama `refactor-v2-integral`; sin cambios de código desde lint y build aprobados. Los 467 archivos del build se compararon por SHA-256 contra el manifiesto del artefacto validado: sin diferencias. Espacio E previo: 5,160,828,928 bytes, por encima del umbral de 5 GB.
- Staging único nuevo validado antes de publicar; 467 archivos, 12,335,689 bytes. Backup fresco: `/opt/traccar/web.bak-20261011-050432`; path guardado en `/tmp/web-backup-path-v2.txt`. Dry run rsync revisado (333 líneas), log `/tmp/web-deploy-20261011-050432.log`. Aplicado preservando owner 984:984. No se tocó Nginx ni se recreó sidecar en esta fase.
- F4bis guardas: web **200**, `/api/server` **200**, billing KPIs sin sesión **401**, salud sidecar **200**. No rollback en esta publicación.
- F5bis smoke desde Windows: web **200**, CRM **401**, billing **401**, devices **401**, server **200**, WhatsApp **401**. Lectura de logs: CRM últimas 100 líneas, Traccar y Nginx últimas 50, todos con comando exitoso y cero líneas error/fail/fatal. Estas comprobaciones no sustituyen pruebas funcionales de todos los flujos.
- Chrome real mediante Playwright: login servicio 200; dispositivos, planes, KPIs, clientes y estado WhatsApp autenticados **200**. Cookie epoch Secure/HttpOnly/SameSite Lax. Estado WhatsApp real `open`, Evolution accesible. Mapa con tiles, ayuda buscando `cortar motor`, cuenta WhatsApp y Cobro revisados visualmente. Cero excepciones `pageerror` y cero respuestas API >=400 durante las vistas recorridas. En Cobro se esperó explícitamente respuesta clientes 200 y se comprobó ausencia de alerta de error; KPIs muestran ceros y tabla carga tres clientes reales, sin 503. No se modificaron clientes ni facturación.
- Capturas nuevas: `docs/screenshots/deploy-prod/prod-mapa.png`, `prod-cobro.png`, `prod-whatsapp.png`, `prod-ayuda.png`. Captura histórica de Cobro fallido preservada en el backup local como `prod-cobro-fallo-503.png`, separada de la evidencia actual. `prod-espejo.png` pendiente: cuenta de servicio sin dispositivos asignados, no se alteraron permisos para fabricar la prueba. La captura del mapa acredita render/tiles y no marcadores. Espejo, iconos y apariencia se validarán con la cuenta real de Miguel.
- Sesión automática cerrada; sin comandos ni mensajes enviados. Sin tokens/cookies en logs, sin commits ni push. Los 13 untracked protegidos siguen intactos; puerta de working tree omitida por autorización explícita del operador.
- Evidencia en `E:\VigilaTeh-backups\deploy-20261010-1521\`: `frontend-v2-artifact-manifest.json`, `frontend-v2-deploy-log.txt`, `frontend-v2-deploy-state.json`, `final-anonymous-smoke.json`, `final-authenticated-ui-smoke.json`, `final-log-review.json`, `deploy-log.txt`.
- **Estado: frontend publicado y smoke automático aprobado; F6 pendiente de respuesta funcional de Miguel.** No se declara todavía cierre completo. Checklist solicitado: login, ocho elementos del menú, iconos mapa, Cobro, estado WhatsApp, cambio apariencia, espejo 2h incógnito, ayuda, modal apagar motor cancelado sin envío, Reportes/Replay/Video. Reportar cada punto OK/fallo.


## Post-deploy fixes — Issue 4 detenido por guarda (2026-10-11)

Autorización de Miguel: cambiar solo teléfono de usuario 1 y workflow, con CSV completo + SHA-256 previo; una prueba ignitionOn en deviceId263; detenerse ante cualquier guarda fallida. Backups: E:/VigilaTeh-backups/deploy-fixes-20261011/. CSV con todos los campos del usuario 1; no se copian su hash de contraseña ni attributes al reporte. Workflow anterior exportado, rollback-state.json y verificación final preservados fuera del repo.

Hashes:
```
3AFFA2CA7CCB087E7E4E4B2C880A9CB5059C4EDFDA2D74F04B20F3AEC5AF6D0E  user-1-before.csv
ED8AA088270979F07CAA707A39BB69FDDF5468A4DFB3671BBA7FAB4F5507D1F1  whatsapp-workflow-before.json
```

Diagnóstico: workflow ejplnFosQayoi0O3 activo. Ejecución4535 llega a Send WhatsApp y Evolution responde400 con exists=false para el teléfono guardado. Usuario1: habilitado, vigente, ignitionOn/Off y device263 configurados. La ejecución4538 se descarta en Supported Event por evento no compatible. El canal web de Traccar es el canal de eventos del navegador, no un webhook que requiera notificator.web.url; no se modificó traccar.xml.

Teléfono anterior, autorizado registrar para rollback: +525612033478. Destino solicitado: +522382192708. Cambio teléfono: 2026-10-11T13:54:46.315055+00:00 UTC; restauración: 2026-10-11T13:54:51.471608+00:00 UTC. Solo usuario1 modificado y restaurado. Workflow: sin cambio aplicado; sin timestamp de modificación exitosa.

Guarda fallida: el importador n8n rechaza --activeState=fromJson en despliegue regular (solo queue/multi-main). Confirmado leyendo el código instalado commands/import/workflow.js; la ayuda de CLI no explicaba esa restricción. No se reintenta. El intento de restaurar workflow usa la misma bandera y también se rechaza; comparación directa de DB con backup acredita que nodes, connections, versionId y activeVersionId nunca cambiaron. Workflow original activo; readiness200; teléfono idéntico al CSV/estado previo.

Prueba controlada: NO enviada (guarda falló antes). Cero eventos sintéticos y cero mensajes enviados por el agente. No hay captura de llegada ni se afirma entrega. Parada expresa respetada; issues5 y deploy restante pendientes. Corrección local del workflow sin commit: payload anidado, teléfono en dígitos para Evolution, selección dispositivos numéricos/string, eventos configurados, fechas inválidas, saltos reales y exclusión de resultados negativos. Pruebas locales verdes; lint global sin errores y build independiente verde. Un build concurrente falló y quedó reemplazado por el independiente; no se publicó frontend ni sidecar y no se hizo commit4.

Incidente de diagnóstico: un filtro demasiado amplio mostró la credencial Firebase del XML en salida de herramienta. La clave no se copia a este reporte ni al repositorio. Rotación pendiente; no se realizó sin alcance explícito. El filtro posterior usa lista cerrada de claves seguras.

### Auto-piloto total — Fase 1 [HUMANO], pendiente de rotación — 2026-10-11

Nuevo prompt recibido (attachment 91421cc6-5d51-4f62-b258-a8a808e77155). Verificación remota con lista cerrada de metadatos: parámetro real notificator.firebase.serviceAccount; type service_account; proyecto vigilateh-88d5f; cuenta firebase-adminsdk-fbsvc@vigilateh-88d5f.iam.gserviceaccount.com; identificador de clave expuesta termina en 29bd8d. La credencial expuesta es una clave privada de cuenta de servicio, por lo que regenerar una API Key/Server Key no la revoca. Se solicita a Miguel crear la clave JSON de esa cuenta, guardar el archivo local fuera del repo en E:/VigilaTeh-backups/deploy-fixes-20261011/firebase-service-account-new.json y revocar la anterior. No se imprime ni se copia material privado al reporte. Rotación, actualización XML, reinicio y commit todavía NO realizados. Parada en [HUMANO] hasta recibir listo; fases posteriores no iniciadas. E: 5,160,706,048 bytes (>5 GB).


### Auto-piloto — Fase 1 completada (2026-10-11)

Miguel confirmó «listo»: credencial JSON nueva guardada y anterior revocada según instrucción humana. Validación local sin exponer secretos: misma cuenta/proyecto, clave RSA válida, identificador distinto, Google OAuth200 con scope firebase.messaging. Actualización exclusiva de notificator.firebase.serviceAccount a 2026-10-11T14:38:59.593711+00:00; todas las otras entradas XML se compararon iguales, incluyendo web.address=127.0.0.1. Backup privado remoto: /tmp/firebase-rotation-20261011-143859/traccar.xml.bak; SHA-256 2bef1084eb4c6a09b2664765f3ed005819246380fd5686a59cdba4831d53b345. Restart y polling con límite90s: servicio active, /api/server200 a 2026-10-11T14:39:10.921049+00:00. No se envió una notificación FCM de prueba; la revocación anterior es confirmación del operador, no verificación IAM desde el agente. JSON temporal remoto eliminado; JSON temporal local eliminado después de instalarlo. Nueva credencial permanece únicamente en la configuración de producción y en el gestor del operador si la conservó allí. Evidencia segura: firebase-validation.json y firebase-rotation-result.json en el backup local. Sin material privado en el repositorio.


### Auto-piloto — Fase 2 detenida por guarda de importación (2026-10-11)

Backups nuevos previos en E:/VigilaTeh-backups/deploy-fixes-20261011/whatsapp-autopilot/: CSV completo usuario1 y workflow previo; ambos SHA-256 verificados contra origen. Backup timestamp 2026-10-11T14:41:19.966278+00:00. Workflow ejplnFosQayoi0O3 y Evolution open antes del intento. Se eliminó la bandera incompatible del intento anterior y se preparó import normal + publish + restart y verificación de versión/nodos.

Guarda import fallida: EACCES permission denied al abrir /tmp/wa-autopilot-import.json. Causa confirmada: docker cp conservó propietario root:root y modo0600 del preparado, mientras n8n corre uid1000(node). El importador no pudo leer el archivo. Preparación incorrecta del agente; no es un permiso de la carpeta Windows ni falta de autorización de Miguel. El intento de restaurar workflow con el mismo procedimiento también falló en lectura. No se reintenta ante la guarda: antes y después, comparación DB con backup acredita nodes/connections/versionId/activeVersionId idénticos y workflow original activo; readiness200. Teléfono usuario1 nunca se modificó en este intento; permanece idéntico al CSV anterior. Cero eventos sintéticos y cero WhatsApp de prueba.

Siguiente corrección concreta, no ejecutada: asignar dentro del contenedor propietario1000:1000 y modo0600 al archivo preparado y al rollback; verificar lectura como usuario node antes de importar. Mantener import normal, publish por ID exacto y restart controlado, sin activeState=fromJson. La guarda ordena rollback/detenerse/reportar, por lo que Issue5 y deploy final no comenzaron. Firebase Fase1 permanece instalada y sana, con la nueva credencial validada; no se revierte una fase anterior exitosa. Lint global y build/PWA verdes confirmados; commit de cierre de Fase1 realizado sin incluir workflow pendiente ni archivos protegidos.

### Auto-piloto final — guarda de espacio antes de Fase 2 recovery (2026-10-11)

Prompt recibido: attachment 3a2852e1-6d30-4f97-99f1-1523be8f2193. Rama refactor-v2-integral, HEAD78eb3aeb; Firebase ya completada. Preflight E: 4,839,641,088 bytes libres (4.84 GB decimales), debajo de la guarda previa de 5,000,000,000 bytes fijada por Miguel. Esa instrucción exige detenerse/documentar/reportar si el espacio cae bajo 5 GB. No se inició P2.1, no import n8n, no cambio de teléfono, cero eventos WhatsApp, sin build ni migración ni deploy. No hay cambios nuevos de producción que revertir. Corrección de ownership1000:1000 + chmod600 ya identificada y autorizada; queda pendiente ejecutar cuando pase la guarda de espacio. Se preservan workflow pendiente, CSV/backups anteriores y todos los untracked protegidos.

Verificación adicional del mismo preflight: Get-Volume reportó E: 2,217,168,896 bytes libres (2.22 GB decimales), HealthStatus Healthy. El espacio disminuyó durante la revisión; no se ejecutaron builds ni podas ni backups nuevos. docker system df: Build Cache6.303GB, Active0, Reclaimable4.316GB; Images7.868GB, Reclaimable3.424GB. Son cifras de Docker, no garantía de recuperación inmediata del espacio físico del VHDX en E:. Sin eliminación de cachés, imágenes, contenedores ni volúmenes en este turno. Parada mantenida por la guarda de espacio.


### Recovery Fase 2 — espacio recuperado y workflow corregido instalado (2026-10-11)

Miguel liberó espacio y pidió revalidar: E:17,677,209,600 bytes libres (>5GB); guarda superada. Backup nuevo completo de usuario1, todos los workflows y workflow activo exacto en E:/VigilaTeh-backups/deploy-fixes-20261011/whatsapp-recovery-20261011; SHA-256 de los tres archivos cotejados contra servidor. No se imprimieron teléfonos completos ni credenciales. Workflow ejplnFosQayoi0O3: import normal (sin activeState), propietario1000:1000 y modo0600 dentro del contenedor, lectura/parseo como uid1000 antes de importar. Mismo procedimiento de ownership en rollback. Publish por ID exacto y restart n8n; verificación activa/currentVersion=publishedVersion y nodos/conexiones esperados, readiness200. Timestamp 2026-10-11T14:58:39.672654+00:00. Evolution open en preflight. Teléfono usuario1 intacto; cero eventos de prueba. Se llegó a P2.6[HUMANO] del último prompt, que exige confirmación explícita antes de actualizar el teléfono. Pregunta enviada con destinos enmascarados; pendiente respuesta. Prueba única preparada con marcador persistente y rollback automático del teléfono a los90s sin confirmación humana, aún no ejecutada.

### Issue 4 cerrado por prueba real del operador; teléfono conservado (2026-10-11)

Miguel respondió al paso humano: «conserva el telefono actual, encendi la moto y ya me llego la notificacion». Esta instrucción sustituye el cambio de teléfono y el evento sintético propuestos. El agente no modificó el teléfono ni envió pruebas nuevas; lectura enmascarada confirmó terminación3478. Entrega real de ignición confirmada por Miguel; no se afirma verificación física independiente ni se conserva captura porque no se adjuntó. Workflow corregido instalado/activo y readiness200 ya acreditados. Issue4 cerrado con esta validación del operador; se continúa a Issue5 y deploy autorizado. Lint global, build/PWA y prueba de workflow verdes antes del commit.


### Issue 5 — recordatorios implementados y verificados en local (2026-10-11)

Backend admin-only: GET/PUT settings, GET últimos20, POST run y test. Automatización deshabilitada por defecto; pruebas manuales exclusivamente al usuario de la sesión, sin aceptar destinatario del body. Días/plantilla validados, normalización de teléfono, Evolution reutilizado, una reserva por usuario cada24h incluso ante timeout. Locks PostgreSQL impiden ejecuciones/envíos concurrentes duplicados. Migración009 idempotente; clave única incluye due_date e is_test para permitir renovaciones futuras sin repetir avisos del mismo ciclo. IDs de motivo compatibles; fechas seleccionadas por configuración real.

Cobro incluye Clientes/Recordatorios, activación guardada explícitamente, días antes/después, plantilla editable, prueba y últimos20 intentos. Cron10:00 America/Mexico_City preparado INACTIVO. Usa credencial Bearer cifrada en n8n y bootstrap de sesión BFF, con cookie de época; no modifica las verificaciones de revocación ni permite Bearer sin época en endpoints protegidos. No guarda datos de ejecución ni reintenta automáticamente. Ver deploy/n8n/BILLING-REMINDERS.md.

Validación: lint global sin errores; build + PWA verdes. Suite general35pass/0fail/1skip (integración requiere DB); integración separada sobre PostgreSQL16 real local2pass/0fail/0skip, incluyendo aplicación009 dos veces, cuatro reglas, concurrencia, renovación de ciclo, límite24h, fallo de transporte, DRY_RUN y401/403/200. Chrome escritorio1440 y móvil375, guardado y prueba simulada, cero pageerror, cero WhatsApp reales. Capturas issue5-recordatorios-local.png e issue5-recordatorios-movil.png. Los datos de capturas son fixtures QA, no evidencia de envío real.

Estado a este checkpoint: deploy de código, migración009 e import cron aún pendientes; Firebase/WhatsApp de fases previas permanecen instalados. Teléfono actual conservado por instrucción de Miguel. Archivos untracked protegidos sin tocar; puerta de working tree omitida por autorización explícita del operador, no se declara limpio. No push.


### Auto-piloto final — despliegue técnico completado; validación humana pendiente (2026-10-11)

Commit local Issue5: `74c79147` — Facturación: recordatorios automáticos por WhatsApp configurables. Sin push. Implementación local terminada antes de modificar producción; migración e import se aplicaron con backups frescos como parte del despliegue guardado.

- Backups frescos: `E:/VigilaTeh-backups/deploy-final-20261011-092803`. Dump binario46417272bytes, cabeceraPGDMP, `pg_restore --list` correcto, SHA-256 `6d7c840911a2010017fe490cbca0a171f26680af072e0a2cca40c5ebd790da50`. Web, sidecar (incluye .env privado), XML y snapshot SQLite/config n8n con hashes en sha256.txt, fuera del repositorio. Bundle final verificado después del commit: repo-final.bundle; SHA-256 `74e104fb4d8cba8898931df66d86069df49bd32b760e7a0f50c5b12a81b20548`. Los respaldos contienen datos privados y credenciales de restauración; no se incorporan al repo ni a las capturas.
- Migración009: tablas/ambas secuencias ownertraccar; registrada en schema_migrations; settings defaultfalse. Clave única incorpora ciclo/fecha e is_test, y reserva antes del transporte para evitar duplicados incluso ante timeout. Ningún dato previo de facturación se modificó.
- Sidecar: backup `/opt/vigilateh-whatsapp/crm-api.bak-20261011-153225`; imagen previa retenida como `vigilateh-crm-final-rollback:20261011-153225`. Desplegados únicamente fuentes de ejecución y migraciones, excluyendo.env/.env.local/node_modules/tests. Composebase+override, build/up solo crm-api con --no-deps. `.env` comparado por hash e idéntico; health200 y settings200. Run con automatización apagada devuelve `{"sent":0,"skipped":true}`; ledger vacío. Endpoints nuevos sin sesión401. No se envió ningún recordatorio real.
- n8n: workflow `vigilatehBillingReminders` importado INACTIVO, activeVersionIdnull. Propietario1000:1000/modo0600 y parseo como uid1000 comprobados antes de importar. Credencial Bearer cifrada en n8n; JSON del repo solo contiene su referencia. Archivo temporal en texto plano eliminado de host y contenedor. Workflow de alertas `ejplnFosQayoi0O3` conserva active/versionId/activeVersionId/nodes; readiness200. Cron no ejecutado ni activado durante el deploy. El GET de sesión BFF con Bearer/cookie de época y el POST run deshabilitado fueron verificados por HTTP; ejecución programada real queda pendiente de activación deliberada del operador.
- Frontend: backup `/opt/traccar/web.bak-20261011-153225`.467archivos publicados; SHA-256 index `662f50cb652cb3946c1036a49c009d61275329783d97135e7dadc155b21927f4` igual al staging. Nginx/Traccar no se reiniciaron ni modificaron en esta fase. Contenedores n8n/Evolution/Postgres de Evolution conservan identidad.
- Smoke público final: web200 / server200 / billing401 / devices401 / whatsapp401. Smoke autenticado con cuenta de servicio: login200, cookies Secure/HttpOnly, KPIs/clientes/settings/reminders/WhatsApp200; WhatsApp `open`. Chrome real: Recordatorios muestra defaults7/3,7 y switchfalse; ayuda «cortar motor» funciona; escritorio1440 y móvil375; cero errores de página o API. Capturas issue5-recordatorios-prod.png, issue5-recordatorios-prod-movil.png y final-ayuda-prod.png. Esta cuenta no tiene vehículos asignados, por lo que esas capturas no acreditan comandos físicos ni espejo Android real.
- Espacio E al cierre técnico: 17052987392bytes (>5GB). No se podaron recursos Docker ni se tocaron openintel-*.

Rollback por fase preparado: frontend mediante rsync desde el backup indicado conservando owner; sidecar mediante restauración del directorio y etiqueta de imagen previa, composebase+override con --no-deps y health200; base completa en traccar.dump; n8n SQLite/config y export anterior en backup. Todas las guardas pasaron; no se ejecutó rollback.

Estado final provisional: Firebase Fase1 completada, WhatsApp Issue4 completado y entrega real confirmada por Miguel, teléfono actual conservado (terminación3478), Issue5 desplegado con automatización deshabilitada, Fase4 deploy/smoke técnico completado. P4.6[HUMANO] pendiente: Miguel debe validar login/menú, modal amigable de Restablecer Motor (cancelar es suficiente), historial reciente, espejo Android y prueba de recordatorio al teléfono de su sesión. Pregunta enviada; no se declara cierre funcional antes de su respuesta. No se solicita repetir la ignición ya validada.

Pendientes posteriores: activar deliberadamente el cron si se desean envíos diarios; contenido de ayuda editable; mantenimiento npm en fase separada; altitudVL110C dependiente de firmware; validación FCM con dispositivo real. No hay tokens, claves ni passwords nuevos en archivos versionados; escaneo del diff antes de commit aprobado. Los13untracked protegidos y capturas preexistentes siguen sin tocar.


### Mobile fixes — Issue 1 completado (2026-10-11)

Causa: literales con mojibake dentro de archivos UTF-8, no charset del servidor. Corregidos CommandSender, CommandHistory, StatusCard y mapStyles; escritos UTF-8 sin BOM. Barrido src: todos los textos decodifican UTF-8 y no quedan secuencias recuperables de mojibake; las letras legítimas de las traducciones portuguesas se conservan. index.html ya declara UTF-8. Chrome escritorio1440 y móviles375/414 muestra vehículo, acción crítica y Úselo con precaución correctamente, cero pageerror y cero comandos enviados. Lint global y build/PWA verdes. Capturas encoding-comandos-1440/375/414.png. Producción todavía sin cambios de esta corrida.


### Mobile fixes — Issue 2 completado en local (2026-10-11)

Wizard nuevo/editar: email editable, teléfono internacional opcional validado, teléfono/email en resumen y contraseña opcional mediante Cambiar contraseña. PUT/POST admin users valida email único sin distinguir mayúsculas (excluye propio id), formato de teléfono, contraseña si se solicita reset; usa Traccar para persistir y conservar attributes/rol/vigencia. Respuesta excluye password/totpKey. Mi cuenta permite editar teléfono para pruebas de cobro. Test backend:401/403, email duplicado409, formatos400, contactos correctos, reset opcional y perfil propio. Chrome recorrió los tres pasos y verificó PUT de email/teléfono sin contraseña al cancelar reset; creación también incluye teléfono. Lint global y build/PWA verdes. Cambio del usuario PRUEBA de producción pendiente del despliegue final y backup previo. No se modifica teléfono del usuario1.


### Mobile fixes — Issue 3 completado en local (2026-10-11)

Causas: banner DRY_RUN y éxito simulado hardcodeados en ClientModal; cualquier fallo de transporte se traducía a Delivery unavailable, ocultando teléfono ausente o configuración incompleta. Nuevo GET admin-only /api/billing/delivery comprueba configuración/estado real de Evolution sin exponer secretos; producción solo habilita WhatsApp cuando open, y DRY_RUN se muestra únicamente si el backend lo confirma. Modal muestra destinatario, bloquea faltante, distingue email/WhatsApp y usa respuesta real para feedback. Notify normaliza teléfono del cliente y devuelve errores accionables; prueba de Recordatorios lee DB del usuario de sesión y dirige a Ajustes → Cuenta si falta teléfono. Tab Recordatorios ya implementado se conserva completo y cron inactivo. Tests de conexión/configuración/simulación/fallo y teléfono ausente, transporte fake; Chrome verifica destinatario, banner de envío real y feedback correcto con mock, cero mensajes reales. Lint global y build/PWA verdes.


### Mobile fixes — Issue 4 completado en local (2026-10-11)

ResponsiveModal centraliza Drawer inferior para ancho <768px y Dialog centrado en escritorio: max90dvh, padding16px móvil, cuerpo con scroll interno y footer fijo fuera del scroll; botones >=44px, título accesible y cierre por Escape. El adaptador Modal migra todos sus consumidores v2 sin duplicar lógica; ClientModal, KillSwitchDialog, SessionRevokedDialog, WhatsAppDialog y filtro extendido de Replay también lo usan. Drawer tiene nivel modal1300 para evitar que el FAB de ayuda1201 tape campos. Wizard móvil muestra el paso actual y conserva los tres indicadores.

Replay: filtros móviles cerrados por defecto y colapsables; mapa separado del panel, gráfica <=30dvh (máximo260px) con scroll interno, gráfica antes de métricas en pantallas pequeñas para que la curva siga visible, controles44px y playback fijo64px encima de navegación56px. Crear espejo mantiene Generar enlace en el footer; el grid usa minmax(0,1fr) y el historial desplaza internamente su tabla.

Chrome real automatizado, datos/transportes simulados: 375x667 y414x896; Usuarios (los tres pasos), Cobro Notificar, confirmación Restablecer Motor cancelada, crear espejo y generar enlace simulado, Apariencia y filtro extendido Replay. Cuerpo desplazado hasta el final sin mover footer, ningún modal supera90dvh, ningún documento tiene scroll horizontal y cero pageerror. Mapa347/516px, gráfica200/260px, playback64px; área visible del mapa supera40vh en ambos tamaños. Regresión de escritorio Usuarios y Notificar aprobada. Ningún comando ni WhatsApp real enviado.

Capturas en docs/screenshots/deploy-prod: mobile-replay, mobile-espejo-crear, mobile-usuarios-editar, mobile-cobro-notificar, mobile-comandos y mobile-apariencia; cada una con variante -414. Son evidencia local con datos QA; Android físico con sesión real de Miguel queda pendiente. Lint global y build/PWA verdes antes de commit. Los diálogos legacy ajenos a v2 no se migran indiscriminadamente.

Working tree: puerta omitida por autorización explícita del operador; los13untracked protegidos y capturas preexistentes permanecen intactos. E mantiene >5GB; docker system df revisado, sin prune ni cambios openintel. Backups nuevos verificados antes de producción; la publicación de estos cuatro fixes sigue pendiente en este punto.


### Mobile fixes completados — deploy técnico; validación detenida por guarda (2026-10-11)

Cuatro commits de implementación, sin push: `d0ff4780` encoding; `5d44ecfc` email/teléfono de Usuarios; `7ff9b26b` destinatario/estado real de facturación; `d1fed0cd` modales y Replay móvil. Lint global y build/PWA verdes antes de cada commit. Chrome local con datos QA a375x667 y414x896: footer visible incluso al desplazar el contenido, sin scroll horizontal de documento, mapa>=40vh, gráfica<=30dvh, playback fijo, cero pageerror. Capturas mobile-*.png y variantes -414. No son acreditación de sesión Android física.

Backups previos verificados en `E:/VigilaTeh-backups/deploy-mobile-20261011-125533`: traccar.dump46440979bytes, PGDMP y pg_restore --list correctos, SHA-256 `5bcc8760bd9216b651029cd84b1cacf75a7011821ad00c916a086b66728d7bd1`; web, fuente sidecar, XML y SQLite/config/workflows n8n con hashes. Bundle final de los cuatro commits verificado. Backup adicional completo del usuario11 PRUEBA: prueba-user-before.csv, SHA-256 `758616d53f7a1e75c15a5918500d1f954b8db2057b60bfa0b74ba249d36d0700`, fuera del repo y sin publicar su contenido.

Deploy sidecar: `/opt/vigilateh-whatsapp/crm-api.bak-20261011-185928` e imagen de rollback `vigilateh-crm-mobile-rollback:20261011-185928`. Solo crm-api se reconstruyó con compose base+override y --no-deps. Health200, settings200, nuevo delivery200 con DRY_RUN=false y WhatsApp configured/available/state=open; endpoints protegidos sin sesión401. .env conserva hash; ledger de recordatorios sin cambios y cero envíos reales. Esquema009 ya existente: no se repitió migración. Workflows n8n idénticos a antes, alertas activas y cron diario inactivo; readiness200. Usuario1 conserva teléfono por comparación hash; no se envió ignición de prueba.

Deploy frontend: backup `/opt/traccar/web.bak-20261011-185928`, 467archivos, SHA-256 index `eff43ec13fb727ec11546d273a40d60af534b80c3910b4444912c5a6fefb2b75` igual al staging. Smoke público: web200 / server200 / billing401 / devices401 / whatsapp401. Nginx/Traccar no modificados; contenedores n8n/Evolution/Postgres de Evolution conservan identidad. No se ejecutó rollback de frontend ni sidecar porque sus guardas pasaron. E libre al cierre 16839340032bytes (>5GB); sin prune ni cambios openintel.

**Guarda de validación PRUEBA: corrida detenida.** La prueba automatizada envió Origin https://vigilateh.duckdns.org al host127.0.0.1:8090. bff.js sameOrigin compara Origin.host con Host, y middleware rechaza mutaciones de origen distinto con403 invalid_origin antes del handler. Es un error del cliente de prueba, no evidencia de fallo del formulario. El script no conservó el cuerpo HTTP del error; el diagnóstico se basa en sus headers/URL y en la rama explícita del BFF. La primera actualización en chat atribuyó el fallo a un campo adicional sin evidencia; queda corregida por este diagnóstico.

Rollback de esa fase aplicado: teléfono anterior de PRUEBA conservado (sin configurar). Export posterior prueba-user-after-guard.csv comparado campo por campo contra el CSV previo: teléfono y TODOS los campos idénticos, sin cambios residuales. El teléfono del usuario1 sigue intacto y no se enviaron mensajes. Script local preparado para usar URL/Origin HTTPS concordantes, **no reejecutado**, respetando la parada solicitada tras fallo de guarda.

Pendientes al reanudar: repetir una sola validación de guardado de teléfono PRUEBA por el endpoint público y verificar DB; smoke autenticado de la nueva UI publicada; validación final Miguel en escritorio/Android y Enviar prueba a mi número usando el teléfono actual de su sesión. Los cuatro fixes están publicados, pero no se declara cierre funcional completo. Rollbacks disponibles: web/sidecar en rutas anteriores, fila PRUEBA en CSV y JSON privado, dump completo y snapshot n8n. No activar cron ni cambiar teléfono del usuario1.


### Recovery R1 completado — R2 validación manual pendiente (2026-10-11)

Único intento de edición PRUEBA por PUT https://vigilateh.duckdns.org/api/admin/users/11, Origin exacto https://vigilateh.duckdns.org y Host vigilateh.duckdns.org comprobados antes de enviar. HTTP200 a 2026-10-11T20:48:46.222630+00:00. Antes: id11, nombrePRUEBA, emailprueba@gmail.com, teléfono sin configurar. Después: mismo id/nombre/email, teléfono autorizado terminado2708; persistencia verificada por SELECT y CSV posterior. No cambiaron otras columnas; attributes recibió únicamente la normalización de role=VIEWER del endpoint existente. Sin cambios de contraseña ni permisos.

Backup nuevo completo de la fila antes del intento, CSV y JSON privado en `E:/VigilaTeh-backups/deploy-mobile-20261011-125533/recovery-validation-20261011-144807`, SHA-256 CSV `758616d53f7a1e75c15a5918500d1f954b8db2057b60bfa0b74ba249d36d0700`. Export seleccionado posterior con SHA-256 `5a2ba989637b2a1b1309f7de53ca04c9f90ca81921c84acffb62149d6c023345`; request con headers sanitizados y resultado R1 conservados fuera del repo. Tokens/cookies/hash de contraseña y teléfonos completos no se publican. El rechazo previo por Origin incorrecto queda resuelto; no se reintentó masivamente ni se redeployó código.

Teléfono del usuario1 conservado, terminación3478; cero mensajes o comandos reales enviados por el agente. R2 enviado a Miguel: Replay Android, enlace espejo2h Android/incógnito y prueba única de Recordatorios. Se informó la diferencia entre el destino2708 pedido y el teléfono3478 de su sesión admin: el botón toma teléfono de sesión; no se cambia el admin por suposición. R2 pendiente de respuesta, por lo que NO se declara Validación final completa ni proyecto cerrado. Cron diario sigue inactivo.


### Validación final completa

Registro de cierre: 2026-10-11T20:54:25.899942+00:00. Miguel confirmó los tres resultados de R2 en el chat. La validación pendiente de la sección anterior queda cerrada; no se requirieron cambios adicionales ni otra publicación.

| Validación | Resultado | Evidencia |
| --- | --- | --- |
| R1 — Editar PRUEBA (id11) | OK | Un PUT con Origin y Host públicos concordantes, HTTP200, teléfono terminado2708 persistido en DB; email sin cambios. |
| R2 — Replay Android, MOTO DT150 | OK | Miguel confirmó recorrido visible, filtros colapsables y gráfica de velocidad legible. |
| R2 — Enlace espejo2h, MOTO DT150, Android/incógnito | OK | Miguel confirmó carga sin pantalla blanca ni login. |
| R2 — Recordatorios, prueba manual única | OK | Miguel confirmó recepción en el teléfono terminado3478 desde el remitente terminado2708, exactamente como quería. |

La diferencia de números queda aclarada por Miguel:3478 es el destinatario de su sesión admin y2708 es el remitente de WhatsApp. El teléfono del usuario1 se conserva; el teléfono2708 se guardó únicamente en PRUEBA durante R1. No hace falta cambiar la cuenta admin. La prueba real de recordatorio fue realizada y confirmada por Miguel; el agente no envió pruebas adicionales, comandos ni nuevas notificaciones de ignición.

Frontend y sidecar publicados con smoke200/200/401/401/401 y backups de rollback previamente verificados. Los cuatro commits de implementación permanecen separados: d0ff4780,5d44ecfc,7ff9b26b,d1fed0cd. Lint global y build/PWA verdes del código publicado conservan validez: este cierre modifica únicamente documentación, sin repetir builds ni cambiar código. Los13untracked protegidos y las capturas preexistentes siguen intactos. Sin push, sin nuevo deploy y sin cambios de Nginx/Traccar/servicios.

**Proyecto cerrado para el alcance de estos fixes y su recovery.** R1,R2,R3 completados, sin validaciones bloqueantes pendientes de esta entrega. Cron diario permanece inactivo por decisión previa; activarlo o ampliar funcionalidades requiere una tarea posterior. Respaldos de producción en E:/VigilaTeh-backups/deploy-mobile-20261011-125533 y evidencia R1 en su subdirectorio recovery-validation-20261011-144807. Confirmaciones R2 registradas sin teléfonos completos ni secretos; evidencia fuente: respuesta directa de Miguel, no captura de WhatsApp.


### Auditoría UTF-8 + export ayuda — publicación detenida por guarda (2026-10-11)

Correcciones locales: seis secuencias mojibake en src/billing/KillSwitchDialog.jsx:62–63 y una etiqueta accesible en src/mirror/MirrorVehiclesPanel.jsx:6. Barrido de 421 archivos: UTF-8 sin BOM; tres Ã legítimas de portugués preservadas; sin los typos comunes solicitados. Inventario por archivo en docs/AUDIT-UTF8-ORTOGRAFIA-20261011.md. Guard de encoding integrado en lint y tres pruebas aprobadas. Lint y build/PWA verdes.

Chrome real con API local simulada en 1440/375/414 px: 54 controles de navegación/modales, 12 comprobaciones extra de espejo público, Reactivar y pasos del wizard, más 30 visitas esperando contenido cargado. Capturas tempranas reemplazadas. Sin mojibake, overflow horizontal, errores runtime ni escrituras API en los controles. Capturas docs/screenshots/audit-utf8. Inspección visual de Suspender móvil, Restablecer escritorio, espejo público móvil, Reportes móvil y Video escritorio. No se enviaron comandos, mensajes ni se modificaron cuentas.

docs/help-preguntas.md conserva 34 preguntas, siete categorías, IDs y keywords originales, con espacios para respuestas e instrucciones de importación; content.json sin cambios. Commits: 652c024c (fix/guard) y d8f3558c (export).

Backup previo en `E:/VigilaTeh-backups/deploy-audit-20261011-150735`: nginx.conf.before con SHA-256, web-audit.tar.gz validado y repo.bundle verificado. Nginx no tenía charset; se añadió charset utf-8 únicamente en http. Backup remoto: `/etc/nginx/nginx.conf.audit-20261011-150735.bak`. nginx -t y reload correctos; active. No se modificaron rutas, TLS, snippets, BFF, sidecar, Traccar o workflows.

**Frontend nuevo no publicado: rollback aplicado y deploy detenido.** Staging `/tmp/vigilateh-web-audit-20261011-151509` creado con modo700; rsync -a propagó ese modo y sha256sum sin sudo falló por permiso. Error del script del agente, no de la aplicación. No se reintentó tras la guarda. Backup restaurado: `/opt/traccar/web.bak-20261011-151509`.

Verificación de rollback: /opt/traccar/web y backup modo755, dueño984:984; SHA-256 de ambos índices eff43ec13fb727ec11546d273a40d60af534b80c3910b4444912c5a6fefb2b75. Árbol completo idéntico al backup por sudo rsync -acni --delete, sin diferencias. Smoke posterior: web200 / server200 / billing401. Nginx -t correcto y active. Se conserva charset utf-8 porque esa fase pasó su guarda.

Pendiente: corregir el script para conservar el modo del directorio web (no propagar el700 del staging), verificar hash con sudo y volver a publicar en una corrida autorizada. Después Miguel deberá revisar Comandos → Apagar Motor y Cobro → Suspender, cancelar sin ejecutar acciones y confirmar ausencia de mojibake; revisar otros modales y las34 preguntas. No se declara deploy exitoso ni cierre manual de esta entrega. Los fixes anteriores ya cerrados mantienen su validación previa.

Working tree: puerta omitida por autorización explícita del operador. Untracked originales y capturas preexistentes conservados. E: más de16GB tras los respaldos. Sin push; sin reintentos de deploy después de la guarda.


### Reintento de deploy auditoría UTF-8 — publicado, validación visual pendiente

Reintento autorizado por Miguel; publicación a 2026-10-11T23:37:12.611508+00:00. Los fixes de auditoría y la exportación ya están publicados: la situación de rollback de la sección anterior queda superada por este reintento. No se declara todavía cierre manual.

Backup fresco: `E:/VigilaTeh-backups/deploy-audit-retry-20261011-173637/web-retry.tar.gz`, validado como tar gzip con web/index.html; SHA-256 `2d275bfcb11e3f555524c9dafadbf7a192ea3eccaf398b32665f44afaa91099d`. repo.bundle verificado y SHA256SUMS disponibles en el mismo directorio. Backup remoto exacto para rollback: `/opt/traccar/web.bak-20261011-173637`.

Permisos previos anotados: directorio raíz /opt/traccar/web modo755, UID:GID984:984 (traccar:traccar); archivos típicos index.html/favicon/manifest modo666 y subdirectorios assets/help modo777. Metadatos completos de la muestra en retry-manifest.json privado. Se aplicó la normalización explícita solicitada por Miguel.

Flujo corregido: rsync desde staging con --no-perms --no-owner --no-group; después chown recursivo984:984 y chmod755 a directorios, chmod644 a archivos. La verificación SHA se ejecutó con sudo. Guard sudo -u traccar test -r /opt/traccar/web/index.html: READABLE_BY_TRACCAR=OK. Revisión exhaustiva de permisos y propietarios: PERMS_OK. Los467 archivos del árbol publicado coinciden por SHA-256 con el build local; índice SHA-256 `467250a9c89846b2003a6dd4adb68bd6b5478ec2c6da67555ed70691f61c3283`. Sin archivos extra ni symlinks.

Smoke público posterior: web200 / server200 / billing401; Content-Type HTML `text/html; charset=utf-8`. No se requirió rollback. Nginx, BFF, sidecar, Traccar, workflows y cuentas sin cambios durante este reintento. No se enviaron comandos ni mensajes. Sin push. Untracked y capturas originales conservados.

Pendiente: Miguel confirma OK/fallo en Chrome escritorio y móvil para Comandos → Apagar Motor, Cobro → Suspender cuenta y otros modales sospechosos. Todos los diálogos deben cancelarse sin enviar comandos ni suspender cuentas. «No podrá iniciar sesión» corresponde a Suspender cuenta; el modal de Apagar Motor mantiene su advertencia de corte de alimentación. Tras confirmación positiva se actualizará el cierre y se creará el commit «Deploy: auditoría UTF-8 + preguntas ayuda a producción», agregando únicamente los documentos de esta entrega.


### Iconos unificados — deploy completado, validación humana pendiente (2026-10-12)

Alcance autorizado: navegación compartida desktop/móvil, controles v2 y auditoría/correcciones P1, guía de estilo y publicación del frontend. Repositorio demo excluido. Registro completo: docs/ICONOS-AUDIT-20261012.md; guía: docs/ICONOS-STYLE-GUIDE.md.

Se conservaron las rutas, permisos admin/no-admin, vehículos v3 y callbacks. Capturas/QA en docs/screenshots/icons-audit:375/768/1440px, nueve glifos comunes, estados de selección, tamaños táctiles, capas/medición/toggles, hover/pressed,63 recorridos de secciones/modales con cero errores runtime y cero escrituras API. Los grupos nativos vacíos se excluyen del grid; rojo de alertas preservado. Lint y build/PWA verdes por fase y antes de la última publicación.

Publicación final a 2026-10-12T23:17:31.338936+00:00. Backups `E:/VigilaTeh-backups/deploy-icons-20261012-171020` y `E:/VigilaTeh-backups/deploy-icons-20261012-171638`, tar web validado, bundles verificados y SHA256SUMS. Primera publicación funcional seguida de corrección visual mínima del grupo vacío, con nuevo build y backup antes de republicar; sin rollback. Snapshot previo a la unificación: `/opt/traccar/web.bak-20261012-171020`. Snapshot inmediato anterior a la versión final: `/opt/traccar/web.bak-20261012-171638`.

Flujo: rsync --no-perms --no-owner --no-group desde staging; chown984:984 y chmod755 dirs/644 files explícitos. READABLE_BY_TRACCAR=OK y PERMS_OK;467 archivos coinciden con el build por SHA-256. Índice `86ac02d1aab03b536b93ecd140d8da04a76ffb5da149af8b153ed03d79189b91`. Smoke: web200 / server200 / billing401. Chrome autenticado en producción verifica glifos/colores/tamaños, seis acciones del mapa, ayuda y cero errores de runtime en los tres anchos. Capturas final-*.png y map-controls-after.png definitivas. No se tocaron Nginx/BFF/sidecar/Traccar/n8n/configuración ni cuentas; solo archivos web. Login/logout de QA sin comandos ni mensajes.

Rollback exacto disponible con sudo rsync -a --delete desde el backup elegido a /opt/traccar/web/; verificar árbol y smoke después. El restore usa los modos/propietario del backup validado, no los de staging.

Estado: deploy técnico completado; pendiente confirmación visual de Miguel para sidebar desktop, bottom bar375px y controles del mapa. No se declara recepción de un OK humano. La validación manual del reintento UTF-8 anterior tampoco se inventa; sus correcciones siguen incluidas en el nuevo frontend. P2/P3 documentadas para futuras fases. Cron/WhatsApp sin cambios. Sin push.


### Multi-tenant + APK v1.0.2 — deploy técnico completado (2026-10-13)

Web feat/super-admin-multitenant y Android feat/v1.0.2 publicados. Fixes 1–4, panel Súper Admin, cuotas 50/50, roles, RLS de nueve tablas y WhatsApp por tenant activos. Migraciones 011/012 registradas. Workflow de ignición publicado/activo; cron de Cobro inactivo. Teléfonos preservados, sin comandos ni mensajes de prueba. Reporte completo y pendientes humanos: REPORT.md.

Backup privado E:/VigilaTeh-backups/deploy-multitenant-20261012-233855, dumps pre-011/pre-012 PGDMP/list/SHA verificados. Web remoto /opt/traccar/web.bak-20261013-005056; sidecar /opt/vigilateh-whatsapp/crm-api.bak-20261013-005056; imagen vigilateh-crm-pre-mega:20261013-005056. Rollback integral en ROLLBACK-MEGA.ps1 dentro del backup: workflow primero, web/APK y backend con RLS desactivado para código anterior; no restaurar DB completa perdiendo telemetría por rutina.

Web: 473 archivos coincidentes SHA, 755/644 y legible por traccar; rsync sin propagar permisos/owner/grupo. APK público SHA verificado, versión 1.0.2/code2; primera actualización desde 1.0.1 requiere instalación manual porque ya usaba code2. Compose debe incluir docker-compose.yml, docker-compose.override.yml y docker-compose.android.yml: omitir el tercero hizo faltar Firebase al recrear; corregido y guard firebaseFile=true. Evolution principal open.

Smoke: web200/server200/billing401/app-version200/APK200 y APIs privadas401. Chrome público 1440/375/414 sin errores; flujos autenticados con fixtures 1440/375/414/768 verdes, no equivalen a validación real. Pendientes físicos, QR de tenant nuevo, SMTP opcional y mejoras P2 detallados en REPORT.md. Sin push; demo y untracked originales preservados.

## Panel Súper Admin y UX móvil — 2026-10-13

Deploy técnico completado después de reconectar E:. Migración 013 aplicada (traccar, RLS forzado); web/sidecar publicados con los tres Compose. Backup fresco: `E:/VigilaTeh-backups/deploy-super-panel-20261013-114901`. Web: `/opt/traccar/web.bak-20261013-114901`; sidecar: `/opt/vigilateh-whatsapp/crm-api.bak-20261013-114901`; imagen: `vigilateh-crm-pre-super-panel:20261013-114901`. Smoke 200/200 y 401 sin sesión en rutas protegidas, 472 archivos SHA-256 correctos, permisos 755/644 y legibilidad OK. Tres dispositivos y todos los teléfonos conservados; Evolution open, Firebase y APK intactos. Sin mensajes ni movimientos reales. Rollback disponible en ROLLBACK-SUPER-PANEL.ps1 del backup; 013 aditiva permanece y RLS no se desactiva. Pendientes: validación autenticada de Miguel y futura APK para MainActivity. Véase SUPER-PANEL-20261013.md.

## Reorganización maestra / APK 1.0.3 — preparación 2026-10-13

Cambios locales y APK firmada listos. Deploy BLOQUEADO: E: no montada y clave SSH ausente. No hubo backup fresco ni writes de producción; 014/015 no aplicadas, no se borraron dispositivos reales, no se movió MOTO DT150, APK pública sin cambiar. Scripts preparados: master_deploy.py y master_post_verify.py en work. La limpieza 014 requiere inventario y backup fresco y se omite si está vacío. Código conserva RLS y FCM. Reporte: MASTER-SETTINGS-20261013.md.

## Reorganización maestra — 2026-10-14

Deploy técnico completado al reconectar E:. Backup fresco `E:/VigilaTeh-backups/deploy-master-settings-20261014-001005`; web `/opt/traccar/web.bak-20261014-001005`; sidecar `/opt/vigilateh-whatsapp/crm-api.bak-20261014-001005`; imagen `vigilateh-crm-pre-master-settings:20261014-001005`; APK anterior `/opt/vigilateh-apk/vigilateh-v1.0.2.apk`. 014 aplicada: 0 borrados, final cero. 015 aplicada, once tablas RLS forzado. Web/sidecar reconstruidos/publicados con tres Compose, permisos/legibilidad y hashes válidos. APK 1.0.3 SHA-256 `45924594c3269fe270f144c17976421d649275057ff58b99034eb536365a18a2`. Smoke 200/200/401/200/200. GPS, teléfonos, FCM conservados; Evolution close (pendiente P1), Firebase presente. Sin rollback ejecutado. ROLLBACK-MASTER-SETTINGS.ps1 restaura código/imagen/web/symlink, conserva esquema/RLS y no sobrescribe DB. Pendientes: reconexión WhatsApp, validación autenticada e instalación APK por Miguel. Sin push.


## Cinco mejoras y Auditoría v2 — 2026-10-14T16:37:29-06:00

Web/sidecar publicados, 016 registrada, seis índices de consulta, hash verificado 10 eventos/0 roturas. Corrección idx_audit_v2_entity evita colisión con 013. Backup fresco: `E:/VigilaTeh-backups/deploy-audit-global-20261014-162920`; web anterior `/opt/traccar/web.bak-20261014-162920`, sidecar `/opt/vigilateh-whatsapp/crm-api.bak-20261014-162920`. `ROLLBACK-AUDIT-GLOBAL.ps1` en ese directorio restaura servicios/archivos/timers, sin restauración automática de DB. Tres Compose; permisos 755/644/readable, SHA web/runtime, smoke público protegido 200/401 en verde. 3 GPS, teléfonos, membresías y tokens push preservados. WhatsApp close, SMTP/Nova ausentes: entrega de alertas pendiente. Sin push ni comandos/mensajes físicos de prueba. Reporte: docs/AUDIT-GLOBAL-20261014.md.


## Georutas, mapa global, roles, geocercas y auditoría — 2026-10-14

Deploy técnico completado; commits por bloque, sin push. Backup fresco E:/VigilaTeh-backups/deploy-georoutes-20261014-185322; PGDMP/listado y SHA-256 local/remoto, web/CRM, bundle, imagen y unidades systemd. Export/SQLite n8n privados bajo n8n-geofence, publicación verificada; cron cobro sigue inactivo.

017 aplicada/registrada; cinco tablas nuevas owner traccar con RLS FORCE (17 en total). Solo crm-api recreado con tres Compose. Web 478 archivos SHA idénticos, 755/644 y legible por traccar; runtime 52 archivos idénticos. Timers audit-verify, audit-alerts, georoutes activos; primer job Georutas éxito, exit 0. Cadena 86 eventos / 0 roturas.

Backups de aplicación: /opt/traccar/web.bak-20261014-185322 y /opt/vigilateh-whatsapp/crm-api.bak-20261014-185322; imagen vigilateh-crm-pre-georoutes:20261014-185322. ROLLBACK-GEOROUTES.ps1 restaura aplicación/unidades/workflow previo; deja 017 aditiva y no revierte posiciones nuevas. Rollback preparado/sintaxis verificada, no ejecutado porque guardas pasaron.

Smoke web/server/health 200, protegidos 401, app/version/APK 200. Se preservan GPS, membresías, teléfonos, FCM/Firebase y APK 1.0.3. WhatsApp open. Cuatro alertas de prueba aceptadas por proveedor, recepción pendiente de Miguel (…3478); no se repiten. Sin movimientos/rutas ficticias ni comandos de motor en producción. Validación Android/geocercas/georutas real pendiente. Detalle: GEOROUTES-20261014.md y REPORT.md.


## Deploy — siete fixes y permisos Manager (2026-10-15)

**Web, sidecar y workflow publicados; smoke verde. Siete commits locales separados, sin push.**

| Bloque | Estado |
| --- | --- |
| 1 — 403 Súper Admin | OK técnico: alcance universal verificado en DB y credencial de servicio. |
| 2 — Auditoría | OK técnico: diseño compacto, colores, inspección y fechas ISO. |
| 3 — Georutas | OK técnico: tabs, lista/detalle/mapa/historial y móvil. |
| 4 — Editar vehículo | OK técnico: campos completos, IMEI inmutable y auditoría. |
| 5 — Mensajes auditoría | OK técnico: mensajes explicativos con emoji/severidad/actor/empresa/fecha. |
| 6 — Notificaciones | PARCIAL: guardado de ocho alertas corregido; WhatsApp aceptó una simulación. Recepción humana y push pendientes. |
| 7 — Manager | OK técnico: asignados y rutas propias, geocercas/avisos/reportes/espejo/rápidos; operaciones administrativas bloqueadas. |

Lint/build verdes, 68 pruebas backend y 26 de integración aprobadas. QA Chrome con fixtures 1440/375/414, comparativas antes/después y login público productivo sin errores. Las pantallas autenticadas productivas requieren validación de Miguel; no se afirman verificadas con su sesión. Preservados tres GPS, membresías, teléfonos, tokens push, APK 1.0.3 y 17 tablas RLS. Evolution open, timers activos, 478 archivos web y 58 runtime por hash; auditoría 119 eventos / cero roturas. Sin migración nueva, sin cambios en demo ni Nginx.

Una sola ignición simulada, ejecución 5471 a las 08:53:05 México, WhatsApp aceptado al usuario 16 / …3478. Push=0: tiene token válido, pero no suscripción ignitionOn/firebase. Usuario 1 conserva teléfono y WhatsApp OFF; no se reactivó. No se enviaron comandos GPS ni se repitieron pruebas.

**Pendientes:** confirmar ese WhatsApp; con la cuenta usuaria habilitar los avisos deseados en Notificaciones por Vehículo y validar push en el próximo evento; revisar los siete bloques con sesiones reales Súper Admin/Manager. Cron diario de Cobro permanece inactivo.

Backup y rollback: `E:/VigilaTeh-backups/deploy-seven-fixes-20261015-084735/ROLLBACK-SEVEN-FIXES.ps1`. Reporte: [SEVEN-FIXES-20261015.md](docs/SEVEN-FIXES-20261015.md). Evidencia: [seven-fixes-deploy-validation-20261015.json](docs/seven-fixes-deploy-validation-20261015.json). Capturas y comparativas: [README](docs/screenshots/seven-fixes-20261015/README.md).


## Diseño, recordatorios y ayuda — 2026-10-15: rollback por guarda

# Diseño, recordatorios y ayuda — cierre de corrida (2026-10-15)

**Seis commits locales completos; despliegue revertido por guarda n8n 404. Producción sana.** No se reintentó.

| Bloque | Resultado |
| --- | --- |
| B1 — Logs 24 h | OK; WhatsApp 08:53 confirmado por Miguel. |
| B2 — Auditoría | OK local, referencias incorporadas; versión anterior en producción. |
| B3 — Georutas | OK local, referencias incorporadas; versión anterior en producción. |
| B4 — Manager | OK local: cuatro tabs y cinco campos con validación estricta. |
| B5 — Recordatorios/suspensión | OK local; 018 aplicada, runtime/jobs no activos tras rollback. |
| B6 — Ayuda editable | OK local; 019/34 preguntas en DB, runtime/web no publicados. |
| Deploy | FALLO de guarda: nuevo webhook firmado devolvió 404. Rollback OK. |

Lint/build verdes; 72 pruebas backend aprobadas (una omitida por entorno), 30 de integración aprobadas. Chrome QA 1440/375/414. Migraciones 018/019 aplicadas juntas y retenidas como esquema aditivo; vencimiento nativo restaurado para compatibilidad con runtime anterior. Sin nuevos mensajes ni comandos GPS.

Smoke tras rollback: web 200, server 200, billing/devices/WhatsApp 401. Web anterior verificado por hash (478 archivos), imagen anterior del sidecar, Traccar mismo PID, workflows/credenciales previos conservados. Nuevo workflow inactivo; tres timers nuevos no instalados. Preservados GPS, membresías, teléfonos y tokens push. No se observaron posiciones nuevas en la ventana, por lo que no se afirma una transmisión real nueva.

**Pendiente P1:** diagnosticar registro/ruta del nuevo webhook n8n y autorizar otro intento con backup fresco; el preflight debe reconocer 018/019 ya instaladas. Validación autenticada productiva y entrega real de recordatorios pendientes. Se conservan las 34 preguntas, incluidas respuestas pendientes de edición.

Reporte completo, commits, comparativas y acciones: [DESIGN-REMINDERS-HELP-20261015.md](DESIGN-REMINDERS-HELP-20261015.md). [Evidencia del rollback](design-deploy-validation-20261015.json).

Backup privado: `E:/VigilaTeh-backups/deploy-design-20261015-132902/`. Sin push. Las secciones siguientes son históricas; la recepción del WhatsApp 08:53 ya está confirmada.

## Reintento diseño 2026-10-15 — completado

# Deploy diseño + recordatorios + ayuda — reintento OK (2026-10-15)

**Web, sidecar y nuevo workflow publicados. Timers nuevos instalados y apagados.** Sin push, sin APK y sin mensajes/pushes/comandos de prueba.

Causa del 404 resuelta: faltaba `webhookId` en el nodo nuevo; n8n registraba una ruta prefijada. Se corrigió solo ese workflow. POST vacío sin firma desde crm-api ahora devuelve **401**. Workflow GPS, versión activa y credenciales conservados; no se probó el webhook GPS.

018/019 reconocidas como instaladas: **no reaplicadas**. RLS forzado en 22 tablas. `firebaseFile:true`. Web: 476 archivos por hash, owner/permisos 755/644 correctos. Smoke **200 / 200 / 200 / 401** para web/server/help/billing; devices y super/tenants 401. Traccar activo con mismo PID, GPS/membresías/teléfonos/tokens preservados. No se observaron posiciones nuevas en la ventana.

| Bloque | Producción |
| --- | --- |
| B1 — Logs | Evidencia anterior conservada; sin envíos nuevos. |
| B2 — Auditoría | Publicado; revisión de Miguel pendiente. |
| B3 — Georutas | Publicado; revisión de Miguel pendiente. |
| B4 — Manager | Publicado; sesión real pendiente. |
| B5 — Recordatorios/suspensión | Código publicado. Timers `disabled/inactive`; no automatización diaria activa. |
| B6 — Ayuda editable | Publicado, 34 preguntas y endpoint público 200; contenido editable por Super. |

Dry-run de 2026-10-15 México: **0 recordatorios / 0 suspendibles / 0 escrituras / 0 mensajes / 0 pushes**. Romero (16): sin vencimiento configurado, ningún recordatorio. Ana Morales (17): vence 2026-11-14, ningún recordatorio hoy. Timers OFF hasta decisión de Miguel.

Lint/build y tres pruebas focalizadas verdes. Auditoría: 178 eventos, cero roturas. Fix local `e7481ac1`.

Backup fresco: `E:/VigilaTeh-backups/deploy-design-retry-20261015-135005/`. Rollback disponible; no fue necesario. [Reporte P1–P7](DESIGN-RETRY-20261015.md) · [Evidencia](design-retry-validation-20261015.json).

**Pendientes:** validar Auditoría/Georutas/Manager/Ayuda con sesión real; decidir timers; confirmar recordatorios reales en el próximo evento sin simular; definir vencimiento de Romero si corresponde y editar respuestas/contactos de ayuda.

Las secciones siguientes son históricas; el rollback del intento previo ya fue superado por este deploy.

## Cierre final — 2026-10-15

R1–R5 publicados. Backup verificado `E:/VigilaTeh-backups/deploy-final-20261015-174003/`. Web `/opt/traccar/web.bak-20261015-174003`; CRM `/opt/vigilateh-whatsapp/crm-api.bak-20261015-174003`; imagen previa y unidades en backup privado. 020 aditiva retenida si rollback; 018/019 intactas. Smoke 200/200/200/401; devices/tenants/copy 401, PID Traccar idéntico. Dry-run 0 recordatorios/0 suspendibles; timers activos (MX 16/10 00:00 suspensión, 08:00 recordatorios). Sin mensajes de prueba. Detalle: [cierre](FINAL-ADJUSTMENTS-20261015.md).
