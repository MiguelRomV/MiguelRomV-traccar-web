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
