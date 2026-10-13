# Verificación web multi-tenant

Fecha: 2026-10-13, America/Mexico_City.

Chrome ejecutado sobre el build de producción local (`vite preview`, puerto 3004), con anchos 1440, 375, 414 y 768 px. Todas las respuestas de las API de negocio y Mapillary se interceptaron con datos ficticios. No se crearon empresas reales, no se enviaron comandos y no se enviaron mensajes de WhatsApp o correo.

`qa.json` registra el resultado por ancho. En los cuatro tamaños pasaron:

- Navegación por rol; el Admin no accede al panel Súper Admin y Viewer solo tiene Mapa y Cerrar sesión en la navegación principal.
- Alta de empresa con cuotas iniciales 50/50, invitación manual y credenciales que desaparecen al cerrar.
- Cambio obligatorio de contraseña temporal antes de entrar a las vistas de la aplicación.
- Detalle de empresa, suspensión y reactivación.
- Mi empresa, cuotas y apertura del QR de WhatsApp de la empresa.
- Registro y eliminación manual de un dispositivo móvil; validación del Android ID y chip de registro.
- Confirmación de eliminación de vehículo bloqueada hasta escribir ELIMINAR; se canceló sin eliminar el vehículo.
- Pantalla Mi dispositivo móvil con Android ID y opciones de copiar/compartir.
- Street View cerrado inicialmente sin consultas; apertura por botón con una consulta, persistencia de abierto/cerrado y cierre correcto.
- Sin errores de runtime ni desbordamiento horizontal de la página. Las tablas conservan su desplazamiento interno.

## Capturas

Por cada ancho se guardaron `super-tenants`, `tenant-whatsapp`, `mobile-register`, `device-delete`, `mobile-device`, `street-view-open` y `map-closed`.

La respuesta simulada de Mapillary no contiene imágenes: las capturas abiertas verifican el mensaje de ubicación sin cobertura, no una fotografía real de producción.

Después del deploy, `production-1440.png`, `production-375.png` y `production-414.png` muestran el login real de producción. `production-public-qa.json` confirma web/server 200, assets sin fallos y cero errores runtime. Se abrió un navegador sin sesión, no se introdujeron credenciales y se bloquearon escrituras. La validación autenticada real queda pendiente de Miguel.

## P2: ficha del vehículo en móvil

La ficha expandida existente tapa los controles inferiores del mapa, incluido Street View, en tamaños móviles. La prueba contrajo primero la ficha mediante su flecha y luego abrió Street View. Las capturas `street-view-open` y `map-closed` muestran ese flujo. No se rediseñó ni se reposicionó la ficha para respetar el diseño actual; queda como mejora de usabilidad posterior.
