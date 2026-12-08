# Street View — fix local y dependencia pendiente

## Causa

`src/map/control/StreetViewMini.jsx` usaba un iframe de Street View Embed si existía `VITE_GOOGLE_MAPS_API_KEY`; si no, mostraba un iframe de mapa satelital (`t=k`). El frontend publicado inspeccionado no contiene una key de Google embebida. El debounce anterior de 2 segundos también podía aplazarse indefinidamente si llegaban posiciones continuamente.

## Cambio preparado

- Imagen mediante Street View Static API (`maps.googleapis.com/maps/api/streetview`), con ubicación, rumbo, fov 80, pitch 0 y `return_error_code=true`.
- Key del build y, si falta, preferencia Google existente de la sesión. Sin alternativa satelital.
- Muestreo de la última posición cada 5 segundos; cambio inmediato al seleccionar otro dispositivo y limpieza del temporizador al desmontar.
- Coordenadas cero admitidas. Mensaje explícito si falta la key o falla la imagen.
- Imagen de 320 × 180 px, sin recortar atribución; contenedor por encima del FAB, bottom 150 px, límites para pantallas pequeñas. Mantiene contraer/expandir.

## Verificación y bloqueo

- Lint y build: OK (logs privados `work/icons-streetview-final-lint.log` y `work/icons-streetview-final-build.log`). Build aislado sobre la misma base de producción conservada en los despliegues de color y FAB.
- Consulta real a Street View metadata con la key de `.env.local` y Referer de producción: HTTP 200, `status=REQUEST_DENIED`, `error_message=You must enable Billing on the Google Cloud Project ...`.
- No se modificó facturación, restricciones, APIs ni ninguna configuración en Google Cloud. No se imprime la key.
- El harness aislado de navegador no concluyó: requiere infraestructura de inicialización de la aplicación (proveedor de traducción y elementos DOM de Loader). No se considera evidencia de panorámica real ni de temporización verificada en navegador.
- Deploy NO ejecutado: la comprobación de panorámica real no puede pasar con la key rechazada. Producción conserva el despliegue de FAB anterior.
- Sin captura de calle: no se sustituye por una imagen falsa ni por satélite.

## Para continuar

Miguel debe habilitar facturación del proyecto correspondiente y confirmar que Street View Static API está habilitada/autorizada, o configurar una key que ya cumpla esos requisitos. Después: validar imagen real y seguimiento con una sesión que tenga vehículos, backup fresco, deploy con permisos explícitos, smoke y captura real.
