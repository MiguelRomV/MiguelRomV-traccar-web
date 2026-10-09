# WhatsApp watchdog

Importar manualmente; inactivo por defecto. No importado ni ejecutado en producción.
Configurar EVOLUTION_URL, WATCHDOG_FROM y WATCHDOG_TO mediante variables de n8n; seleccionar credencial Header Auth (nombre apikey) en los tres nodos HTTP y credencial SMTP en email. Nunca incluir claves en JSON.
Si n8n y Evolution están en hosts distintos, {{EVOLUTION_URL}} debe ser accesible desde n8n. localhost solo sirve si comparten el contexto de red.
Cada cinco minutos consulta state. Si no está open, intenta un restart, espera treinta segundos y vuelve a consultar. Si sigue caído, correo como canal independiente. Static data limita a una alerta por hora en ejecuciones activas (no garantiza persistencia en pruebas manuales).
Antes de activar, probar credenciales e importación en la versión instalada de n8n. Los tres nodos HTTP continúan por la salida regular al fallar; state desconocido pasa por recuperación y alerta independiente. Si SMTP falla, no hay entrega; revisar ese canal antes de activar.
Alternativa: webhook connection.update de Evolution con autenticación, deduplicación y el mismo límite de alertas para aviso inmediato. Configurarlo requiere aprobación separada.
