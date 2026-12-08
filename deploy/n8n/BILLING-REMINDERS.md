# Recordatorios de pago

El workflow se importa **inactivo**. La base de datos también inicia con `reminders_enabled=false`. Ambos controles deben habilitarse por decisión del operador; importar no envía mensajes.

- Horario: 10:00 de America/Mexico_City.
- Credencial n8n `vigilatehBillingBearer` / tipo `httpBearerAuth`: token de la cuenta de servicio, almacenado cifrado en n8n. El JSON del repositorio contiene únicamente su referencia.
- Primero GET `/api/session` con Bearer obtiene la cookie de época y establece el grant permitido por el BFF. Después POST `/api/billing/reminders/run` usa Bearer y esa cookie. No se omite la verificación de revocación; una cuenta revocada o un token expirado debe corregirse antes de ejecutar. No hay reintentos automáticos de los nodos HTTP.
- No se guardan datos de ejecución, para evitar persistir los datos de cuenta devueltos por sesión.
- La UI permite guardar días y plantilla, consultar los últimos 20 intentos y enviar una prueba al teléfono de la cuenta iniciada. La prueba funciona con la automatización deshabilitada y cuenta para el límite de un intento por usuario cada 24 horas.
- El ledger reserva el envío antes de contactar Evolution. Un timeout se registra como no confirmado y bloquea reintentos para evitar mensajes duplicados. La clave única incorpora el vencimiento del ciclo: renovar la suscripción permite los avisos del mes siguiente.
- Los IDs de motivo `upcoming_7d`, `overdue_3d`, `overdue_7d` se conservan por compatibilidad; la selección real usa los días configurados. La UI muestra “Por vencer” / “Vencido”.

Importar siempre como uid 1000 tras `chown 1000:1000` y `chmod 600` del archivo dentro de n8n. No usar `--activeState=fromJson`, ni publicar este workflow durante el deploy.
