# Llamadas de emergencia

## Backend

La migración `021_emergency_calls.sql` crea puentes por empresa, configuración por vehículo y el historial/cola. Aplica las migraciones con el procedimiento normal del sidecar antes de habilitar el menú. Configura `EMERGENCY_CALLS_EVENT_TOKEN` con un secreto aleatorio distinto de las credenciales de Traccar; el endpoint queda deshabilitado si falta.

El adaptador de eventos debe enviar `POST /api/internal/emergency-calls/event` con `Authorization: Bearer <EMERGENCY_CALLS_EVENT_TOKEN>` y JSON como:

```json
{
  "eventId": "identificador-unico-del-evento",
  "deviceId": 123,
  "type": "ignitionOn",
  "eventTime": "2026-12-08T05:30:00Z",
  "attributes": {}
}
```

También se acepta `batteryDisconnect` o un evento `alarm` cuyo atributo `alarm` indique `powerCut`, `batteryDisconnect` o `batteryRemoved`. El backend valida la empresa activa, vigencia del servicio del Manager, horario `America/Mexico_City`, enfriamiento de 15 minutos y conexión del puente antes de poner la llamada en cola. La cola permite una llamada activa por puente, hasta cinco intentos y usa el número secundario en los dos últimos.

El flujo activo `deploy/n8n/whatsapp-workflow.json` recibe el webhook de Traccar (`event`, `device`, `position`) y entrega las notificaciones a `/api/internal/tenant-whatsapp` y `/api/app/send-push`. Ambos receptores del CRM API evalúan `ignitionOn` y `alarm` con subtipo de desconexión de batería en Modo Centinela; el flujo conserva `eventId`, `eventTime` y `alarm` para deduplicar y reconocer `powerCut`, `batteryDisconnect` o `batteryRemoved`. Si los dos receptores reciben el mismo evento, la clave de evento evita duplicar llamadas. El endpoint `/api/internal/emergency-calls/event` sigue disponible para un adaptador externo autenticado cuando esa instalación no use el flujo n8n.

## Aplicación Android

El proyecto nativo está en `deploy/emergency-call-bridge-android`. Construye el APK desde esa carpeta con `gradle :app:assembleDebug` y distribúyelo de forma privada a celulares dedicados. La URL del servidor debe ser HTTPS; el token de WebSocket se guarda cifrado con Android Keystore.

Durante la instalación, concede `CALL_PHONE`, `READ_PHONE_STATE`, `READ_CALL_LOG` y notificaciones, y excluye la app del ahorro de batería. No necesita ser el teléfono predeterminado ni solicita `RoleManager.ROLE_DIALER`. El puente inicia cada llamada con `Intent.ACTION_CALL`, observa el estado de telefonía y consulta el último registro saliente coincidente para identificar si se contestó. Mantiene el WebSocket en un servicio en primer plano de uso especial e intenta reactivarlo después de reiniciar Android; algunos fabricantes pueden exigir abrirla una vez tras el reinicio.

Antes de producción, valida estos permisos y la llamada en los modelos Android destino: `READ_CALL_LOG` es un permiso restringido y el instalador debe permitirlo; además Android limita abrir actividades desde segundo plano, por lo que el sistema/dispositivo debe permitir iniciar `ACTION_CALL` al recibir una alerta. Si el sistema bloquea alguno, el puente reporta el intento como fallido en vez de marcarlo como contestado.

En Ajustes del administrador, guarda el número de la SIM, genera un código de vinculación (vence a los diez minutos) y captura ese código una sola vez en la app. La app recibe una llamada por vez, no reproduce audios y reporta el resultado para continuar la cola o detenerla.

Las pruebas de punta a punta requieren un puente Android con SIM y un teléfono receptor de QA: el botón “Llamada de prueba” origina una llamada real al teléfono guardado en la cuenta del administrador.
