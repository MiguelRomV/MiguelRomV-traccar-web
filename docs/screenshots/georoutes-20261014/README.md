# QA de Georutas — 2026-10-14

Chrome real automatizado con Playwright, viewport 1440×1000, 375×667 y 414×896; sin errores de runtime ni desbordamiento horizontal.

Estas capturas funcionales usan **fixtures locales**, usuarios/dispositivos ficticios y respuestas de rutas deterministas; no muestran datos ni una sesión autenticada de producción. Las pruebas esperan el trazo verde renderizado, no solo la existencia del canvas. Los mapas base son públicos.

Ver georoutes-qa.json: agrupación por empresa y badge, fallback de direcciones, wizard completo, guardar con footer visible y edición real de waypoints por clic/arrastre/borrado con solicitudes recalculate.

qa.json y geofence-notifications-* cubren guardado nativo + notify-config para entrada/salida por vehículo. Las pruebas de aislamiento, compensación, persistencia, estados, auditoría y entrega simulada están en tenant.integration.test.js y georoutes.test.js.

production-* documentará por separado la UI pública real de login, sin introducir credenciales ni ejecutar operaciones de negocio. La validación de GPS y recepción push/WhatsApp en teléfono queda pendiente de Miguel.
