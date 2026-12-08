# Creación de dispositivos — evidencia

2026-10-13. Chrome sobre el build final local a 1440, 375 y 414 px. API interceptada con datos ficticios: estas capturas no representan altas reales en producción.

- `button-*`: botón Nuevo dispositivo.
- `modal-*` y `modal-bottom-*`: campos, tipo/color/tamaño, usuario, grupo y notas; contenido con scroll y acciones visibles en móvil.
- `created-*`: creación simulada y actualización de la tabla/icono.
- `duplicate-*`: validación inline del IMEI duplicado.
- `quota-*`: límite 50/50, sin enviar POST cuando el frontend detecta cuota llena.
- `qa.json`: resultado por ancho, también Manager/Viewer y prefijo Android.

`production-*` y `production-public-qa.json` corresponden al login real de producción, con navegador sin sesión, sin credenciales y sin escrituras. La comprobación autenticada y la creación de un vehículo real quedan para Miguel.

El backend se probó por separado con PostgreSQL real: scope de Manager, aislamiento, duplicados, permisos, cuota concurrente, rechazo del dispositivo 51 con 50 existentes y registro de un celular para el endpoint usado por la APK. No se enviaron notificaciones ni comandos reales.
