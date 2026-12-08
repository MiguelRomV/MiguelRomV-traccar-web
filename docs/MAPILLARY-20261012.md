# Mapillary — integración y publicación 2026-10-12

## Implementación

- StreetViewMini usa `graph.mapillary.com/images`, con bbox ±0.002°, limit 1 y los campos solicitados. Muestra la primera imagen de la consulta; no se afirma que el API ordene por distancia.
- Foto mediante `<img>`, imagen de 320 × 180 px, contenedor inferior derecho por encima del FAB. Capa 7 para que la tarjeta del vehículo no oculte el cuadrito.
- Consulta inmediata al seleccionar otro vehículo y muestreo de su última posición cada 30 segundos. Timeout 10 segundos, cancelación al desmontar y sin solicitudes concurrentes.
- 401/403 y OAuth 190: token inválido/expirado. Timeout/falla de red: sin conexión. Cero resultados: sin imágenes. 429 y códigos de rate limit: última imagen exitosa del mismo dispositivo.
- Crédito y enlace a Mapillary. Sin Google ni alternativa satelital en este componente. Variables de Google conservadas en el entorno.
- No existe `src/demo/networkGuard.js` ni whitelist equivalente en este repo. Producción no envía CSP restrictiva; Chrome confirmó acceso a graph.mapillary.com y al CDN de la imagen. No se modificó el repositorio separado de demo.
- Token leído desde `.env.local`; el valor inicialmente disponible estaba incompleto y Miguel lo corrigió. No se registra el token ni se versiona el archivo de entorno.

## Validación

- Cinco pruebas unitarias en `scripts/qa/mapillary.test.cjs`: consulta, vacío, autenticación, rate limit, timeout/cancelación; todas verdes.
- Chrome local sobre build: selección, throttle 30 segundos, caché ante 429, mensajes de vacío/autenticación, contraer/expandir; imágenes simuladas solo para estas pruebas de errores.
- Lint y build aislados: OK (`work/icons-mapillary-release-*.log`). Se conservó la base desplegada y los cambios previos de color/FAB; cambios concurrentes ajenos quedaron intactos y fuera del artefacto.
- API real: token válido, HTTP 200. Ubicación consultada de MOTO DT150 y dos puntos de recorrido: cero imágenes con bbox solicitado. Centro de Tehuacán: una imagen real. No se amplió el radio ni se reemplazó la ubicación del vehículo en producción.
- Capturas en el frontend publicado a 1440/375 px: foto real descargada directamente de Mapillary, con ubicación de cobertura claramente rotulada como prueba visual. La captura de MOTO muestra el estado sin cobertura.
- Limitación: la cuenta técnica no tiene vehículos asignados. Para renderizar las capturas se aportó la posición leída de producción mediante fixtures REST/WebSocket de solo lectura; la muestra con cobertura usa un punto identificado del centro de Tehuacán. No se modificaron registros, permisos ni se enviaron comandos. Pendiente confirmación de Miguel con su sesión real.

## Publicación y rollback

- Backup: `/opt/traccar/web.bak-20261012-194243`.
- Copia local: `E:/VigilaTeh-backups/deploy-mapillary-20261012-194243`.
- `rsync --no-perms --no-owner --no-group`, owner 984:984, directorios 755, archivos 644; lectura por Traccar OK.
- 467 archivos con SHA-256 idéntico al build. Index SHA-256: `b69942074fa1337c4d1897919df0ca125fb8e0f1ba2bb86881128984a706627d`.
- Smoke: web 200, server 200, billing 401.
- Hubo tres restauraciones automáticas por problemas del script de captura (posición inicial por WebSocket no simulada, lista móvil colapsada, selector de icono eliminado en build de producción). Se corrigió y probó la secuencia completa en local antes de la publicación final; el artefacto no cambió entre publicaciones.
- Sin push. Nginx, sidecar, Traccar, n8n, teléfonos y permisos sin cambios.

## Evidencia

- `screenshots/mapillary/prod-moto-dt150-sin-cobertura.png`
- `screenshots/mapillary/prod-tehuacan-calle-1440.png`
- `screenshots/mapillary/prod-tehuacan-calle-375.png`
