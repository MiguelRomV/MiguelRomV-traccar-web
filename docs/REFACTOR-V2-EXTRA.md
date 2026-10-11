# VigilaTeh — refactor extraordinario

Fecha: 09/10/2026. Rama refactor-v2-integral. Base e26dc0c2.

Cuatro tareas, cuatro commits separados; sin push ni deploy. Los 13 untracked previos permanecen protegidos.

| Tarea | Estado | Evidencia |
|---|---|---|
| 2 Diseño | completada | Tokens, tema claro y 14 componentes v2 con PropTypes; Cobro, Notificaciones, Replay y reportes; lint/build verdes |
| 4 Comandos | parcial | UI por rol, gateway validado, historial propio y test 401/403/offline/tipo; lint/build verdes; APN/velocidad sin plantilla y GPS físico pendientes |
| 1 Ajustes | parcial | Cuenta, contraseña, sesiones y Usuarios wizard/API probados; cierre global no disponible de forma segura |
| 3 Video | completada | Event, Live, History y Setting; rutas y menú solo admin; endpoints vacíos y PUT 501 probados; sin transmisión real |

## Decisiones

- Traccar 6.15.3 define positionSingle para consulta puntual; no sustituir por positionPeriodic, que cambia el intervalo de reporte. Validar soporte por dispositivo.
- Un HTTP aceptado no confirma ejecución física: historial sent hasta ACK. Sin pruebas que envíen comandos reales.
- Código oficial consultado: https://raw.githubusercontent.com/traccar/traccar/v6.15.3/src/main/java/org/traccar/model/Command.java y SessionResource.java en el mismo directorio api/resource.
- SessionResource revoca token individual y termina sesión actual; no ofrece cierre global de sesiones web. Un guard sidecar solo protege rutas que atraviesen ese guard; no anunciar revocación global hasta cubrir REST/socket/directo.
- Retener lógica de tracking/replay/reportes y no enviar avisos reales. DRY_RUN permanece activo.
- Comandos: Vite enruta send al sidecar; validación de sesión, acceso y dispositivo online, noQueue=true, tipo soportado y control admin de avanzados. Historial creado por backend antes de enviar, enviado/fallido por resultado HTTP, éxito reservado al ACK. Reintentos existentes preservados; un reintento genera registro adicional. Denegación avanzada auditada. Cliente solo ve su propio historial.
- APN no tiene comando universal. Velocidad máxima requiere unidad/plantilla validada por protocolo; controles deshabilitados y explicados. No se ensaya apagado ni comando real contra dispositivos del respaldo.
- Ajustes contiene únicamente Cuenta y Usuarios (admin). Treinta páginas antiguas archivadas sin imports runtime, rutas antiguas redirigen a Cuenta. Registro 30 días y huella SHA-256 de credencial para identificar sesión actual sin guardar token/cookie; primera actividad registrada no se presenta como una fecha de login conocida. Alta/ubicación se omiten cuando no existen.
- Wizard crea usuario deshabilitado, asigna permisos nativos Traccar y políticas de comandos por dispositivo en DB, activa tras suscripción. Password y confirmación con checklist, generación criptográfica, resumen/copia explícita sin persistir contraseña en sidecar. Error intermedio conserva cuenta deshabilitada y permite reintentar. Cambios de geocercas pasan por gateway; exportación restringe opciones UI, no impide copiar datos que el usuario puede consultar.
- Prueba integrada adicional pasó en PG/Traccar locales: provisión, activación, 401/403, permisos, perfil sin escalada, auditoría actual, contraseña actual inválida/reemplazo válido, extender, suspender/reactivar y soft delete. Sin mensajes ni comandos físicos. Revocar otras sesiones responde 501 y UI explica el límite sin toast de éxito ficticio; pendiente gateway integral REST/WebSocket/acceso directo.
- Primer smoke tras reiniciar sidecar encontró 502 transitorios antes de disponibilidad. Health y endpoints revisados después; repetir con servicios listos. Capturas usan exclusivamente DB sintética aislada. Entorno restaurado se volverá a dejar activo al cierre.
- Smoke repetido con servicios listos: pasado, cero errores de consola, cero comandos reales. Cuenta, Usuarios, wizard pasos 1/3, comandos por rol y confirmación CONFIRMAR capturados; lint global y build/PWA verdes antes del commit de Ajustes.

## Validación final

- Ocho pruebas backend aprobadas: autorización, auditoría, permisos/historial, DRY_RUN, validación, gateway de comandos y stubs de Video. Adaptadores de envío simulados: ningún comando GPS real.
- Integración de Cuenta/Usuarios ejecutada contra PostgreSQL y Traccar locales en DB sintética independiente: provisión, permisos, activación, cambios de contraseña y perfil, extensiones, suspensión y eliminación lógica. Sin tocar cuentas del respaldo.
- Quince capturas Playwright en `docs/screenshots/refactor-v2-extra/`, cero errores de consola. Replay espera controles y canvas montados antes de capturar; se comprobó carga de interfaz, no recorrido físico ni disponibilidad de cartografía externa.
- Capturas de comandos usan dispositivo sintético marcado online y tipos de comandos simulados para revisar la UI. El endpoint de envío está interceptado durante estas capturas; no constituyen validación física del GPS.
- Video devuelve datos vacíos deliberadamente. No hay cámaras, grabaciones ni streaming ficticios. Configuración y funciones futuras muestran su estado explícitamente.
- Lint global sin errores ni warnings y build/PWA correctos antes de cada commit. `build/index.html` y assets generados. Escaneo de cambios para evitar credenciales antes del cierre.

## Riesgos y límites

- Cerrar otras sesiones sigue pendiente: hace falta cubrir todos los accesos REST y WebSocket, además del acceso directo a Traccar. La UI informa el límite; no anuncia éxito. No se implementó una tabla que aparentara revocación sin cubrir esas rutas.
- Las políticas adicionales por dispositivo y comandos avanzados se aplican en el gateway. Antes de producción hay que impedir que clientes eludan ese gateway accediendo directamente al endpoint nativo de Traccar.
- Provisión y permisos coordinan Traccar y PostgreSQL sin transacción distribuida. Se conserva el usuario inicialmente deshabilitado y se permite reintentar; revisar fallos intermedios antes de habilitar manualmente una cuenta.
- La IP mostrada es la observada por el servidor; en local puede corresponder a Docker. Para IP pública correcta en producción debe validarse la cadena de proxies. Primera actividad registrada no equivale a inicio histórico de sesión.
- APN y velocidad máxima requieren comandos/unidades específicos del protocolo; permanecen deshabilitados. Un envío aceptado mantiene estado enviado hasta confirmación real del dispositivo.

## Pendiente de Miguel y próximos pasos

1. Revisar localmente Cuenta, Usuarios, Comandos, reportes y las cuatro vistas de Video.
2. Validar comandos en un GPS de pruebas, con condiciones seguras para motor; confirmar ACK, protocolo y unidades antes de habilitar APN/velocidad.
3. Completar gateway integral y revocación global antes de desplegar. Configurar cámaras y almacenamiento en una fase posterior.
4. Autorizar un despliegue separado después de la revisión. Esta corrida no hace push ni deploy.

## Commits

- `9e67adfe`: UI v2: sistema de diseño unificado aplicado a todas las secciones.
- `cb6775f7`: Comandos: vista por rol, funcionalidad real, bloqueo backend de avanzados.
- `e68c73c0`: Ajustes: simplificado a Cuenta + Usuarios con wizard completo.
- Cuarto commit: Video: nueva sección con Event/Live/History/Setting (estructura y placeholders), incluye este cierre y capturas finales.

Los 13 untracked previos se conservaron sin modificar ni incluir en commits; puerta de árbol sucio omitida por autorización explícita del operador.

## Entorno entregado

- URL local para Chrome: http://localhost:3001. Vite usa Traccar en http://127.0.0.1:18082, nunca el túnel SSH 8082.
- PostgreSQL propio y Traccar local 6.15.3 activos con `traccar_local` restaurada. Recuento final conservado: 4 usuarios, 3 dispositivos, 1.177.804 posiciones y 3.554 eventos. Migración 006 aplicada a tablas auxiliares.
- Sidecar activo en 8090, DRY_RUN=true y Evolution en dirección local inaccesible. `/api/crm/health` es alias del health existente.
- HTTP 200 comprobado en Traccar `/api/server`, sidecar `/api/crm/health`, Vite `/`, y ambos endpoints a través de Vite.
- E: conserva 5.275.234.304 bytes libres, sobre el umbral exigido. Se revisó uso Docker; no se ejecutó limpieza ni se modificaron contenedores openintel.
- Escaneo sin claves privadas, JWT, contraseñas ni teléfonos nuevos. Las coincidencias IPv4 corresponden a loopback de pruebas; fixtures y configuración local sensibles permanecen fuera de Git.

## Corrección urgente del mapa — 09/10/2026

**Causa raíz:** `src/map/core/mapUtil.js:140` accedía a `theme.palette.geometry.main` cuando una geocerca no tenía color propio. `src/map/MapGeofence.js:57` llamaba al conversor durante el render. El tema v2 omitió las extensiones legacy `geometry`, `neutral` y `alwaysDark`; el objeto undefined era `palette.geometry`, no el usuario ni un atributo renombrado de la geocerca. Reproducido en Chrome con el código anterior servido exclusivamente al navegador de pruebas: mismo TypeError y mismas líneas del stack informado.

**Arreglo mínimo:** recuperar esas tres entradas en `src/common/theme/v2/theme.js`; normalizar attributes ausentes/null; color con fallback a geometry, primary y azul seguro; rechazar áreas ausentes, WKT no reconocida y círculos inválidos retornando null. MapGeofence filtra resultados null y el editor evita añadir/seleccionar una feature inexistente. Se conservan círculos, polígonos y líneas legacy y colores personalizados, incluyendo valores válidos cero para opacidad/ancho. Sin try/catch genérico.

**Segundo error encontrado:** al inyectar una geocerca sin nombre durante la interacción, `MainToolbar.jsx` fallaba en `a.name.localeCompare`. Se corrigió únicamente el ordenamiento de geocercas para tolerar nombre ausente y entradas null.

**Pruebas:** cuatro regresiones Node aprobadas sobre el código real del conversor con bibliotecas geométricas reales: ausencia de tema/attributes, fallbacks/estilos con cero, áreas inválidas, coordenadas de polígonos legacy. Lint global y build comprobados antes del commit.

**Evidencia visual:** `docs/screenshots/refactor-v2-extra/mapa-geocercas-fix.png`: Chrome mostrando cartografía OpenStreetMap, dos vehículos QA y ficha del vehículo seleccionado. La prueba usa datos sintéticos e intercepta APIs, sin escribir al backend, sin comandos y sin producción; no es una sesión real de Miguel. Se ejercitaron selección, zoom/pan y apertura/cancelación del control de geocercas. No se observó un nuevo TypeError tras los guards.

**Límite de verificación:** la última prueba UI llegó a detectar vehículos y geocercas renderizados, pero su segunda consulta de features devolvió cero en otro frame y la aserción final falló. Se cambió el harness para conservar el conteo del mismo frame que cumple la espera. No se declara pasada la corrida integral: el operador detuvo Computer Use con Escape y no se retomó el control de Chrome. Queda pendiente repetir esa comprobación y la inspección manual de Console/Network en la sesión real de Miguel. DevTools estuvo abierto en el Chrome de pruebas; no se obtuvo una captura conjunta de Console/Network.

Commit separado solicitado: `Fix: mapa crashea por geofenceToFeature con atributo undefined`. Sin push ni deploy. Los 13 untracked protegidos permanecen intactos.

## Revisión en la sesión real de Miguel — 09/10/2026

Miguel abrió la sesión autenticada en el navegador integrado y autorizó continuar la revisión. Esta verificación utiliza `traccar_local` y datos del respaldo, sin fixtures ni mocks de red. Sustituye la limitación anterior de no poder inspeccionar la sesión real; la prueba sintética sigue siendo una evidencia separada.

- Mapa estable: tres dispositivos listados, marcadores visibles, selección de VT900 PRUEBA/NUEVO, zoom y desplazamiento. Cuatro geocercas existentes cargadas en el editor; selección de Casa y apertura/cancelación de herramientas sin guardar. No reapareció geofenceToFeature ni localeCompare.
- Cuenta e historial cargan. Usuarios muestra las cuatro cuentas; el wizard abre y valida el primer paso sin crear usuarios. El error observado durante el reinicio del sidecar desapareció al repetir la consulta con servicio disponible.
- Comandos carga vehículos reales y deshabilita acciones de dispositivos offline. No se envió ningún comando.
- Cobro muestra tres clientes existentes y ausencia de suscripciones; Notificaciones carga sus opciones. No se alteraron pagos, cuentas, alertas ni permisos.
- Reportes de Eventos, Viajes y Geocercas cargan filtros/tablas. No se declara probado cada rango/exportación.
- Video: En vivo, Eventos, Historial y Configuración cargan con sus estados vacíos previstos.
- Replay: consulta de VT900 PRUEBA del 8 de octubre muestra recorrido, tramos de paradas/movimiento, gráfica y mensajes reales del respaldo.

### Fallos detectados y corregidos durante esta revisión

1. La ficha del mapa consultaba `GET /api/commands/send?deviceId=...`; Vite lo enviaba al sidecar, que solo implementaba POST, causando 404. Se añadió GET autenticado, validación de acceso al dispositivo y reenvío de consulta a Traccar. Clientes reciben únicamente comandos rápidos por GPRS. Pruebas cubren 401, dispositivo ajeno 403, filtro cliente y respuesta admin. La lista de tipos volvió a cargar en la ficha real sin 404.
2. Replay pedía eventos sin `Accept: application/json`; Traccar devolvía XLSX (cabecera PK), que fallaba al parsear JSON. Se añadió el header igual que en los reportes existentes; tras recargar, la pestaña Mensajes muestra los eventos del recorrido sin el error.
3. El render de opciones de BaseCommandView propagaba `key` dentro de props. Se separó la key antes del spread. Tras recargar y abrir de nuevo el selector, no aparecieron mensajes nuevos de ese error; el registro histórico conserva la advertencia anterior.

Doce pruebas backend/conversor aprobadas y lint/build globales antes del commit. Persisten avisos no fatales de sprites/cartografía e imágenes de vehículos que se cargan de forma asíncrona. El navegador integrado permite revisar logs; no se afirma haber capturado un panel Network de Chrome externo.

Pendientes de producto observados: el formulario de comandos de la ficha del mapa sigue siendo legacy y debe unificarse con las confirmaciones de Comandos; al recargar un enlace de Replay con fechas, el filtro visual puede indicar Hoy aunque la URL consulte otro período. Se documentan sin ampliar esta corrección a una reescritura de flujos. Sin push ni deploy; producción y archivos protegidos intactos.

## Ajustes finales solicitados — 09/10/2026

### Ajuste 3 — Dispositivos en Ajustes

Completado: ruta `/settings/devices` y menú exclusivos de administrator, DataTable v2, preview por fila, estado y última posición. Modal de 640 px con los 13 tipos (tres columnas, quinta fila para el tipo 13), siete colores y preview de 200 px. PUT nativo a Traccar con lectura previa para conservar todos los atributos y actualización inmediata de Redux. Los atributos persistidos tienen prioridad sobre preferencias antiguas del navegador; se mantiene el cache por tipo/color.

Verificación automatizada en Chrome: 13 opciones, cambio Pickup/Rojo, guardar, conservación de atributo ajeno y navegación al mapa sin recarga con feature pickup/#E53935. La prueba intercepta el PUT y usa datos sintéticos: no certifica por sí sola escritura real en Postgres. Capturas `ajustes-dispositivos.png` y `ajustes-editar-apariencia.png`. Sin errores de runtime. Lint/build globales comprobados antes del commit; los 13 untracked originales permanecen intactos.

### Ajuste 2 — Los 13 iconos

Refinados los 13 archivos SVG: viewBox 100×100, 36–52 paths por vehículo, grupo body-fill/currentColor, ruedas con aro y detalle, ventanas negras con reflejo, faros y luces traseras, sombra proyectada, iluminación superior y sombreado lateral/frontal. Sedán con techo curvado y dos puertas; pickup con batea abierta acanalada; motos con piloto/casco y caja en reparto; caja gris en camión de carga, tolva en volteo, ventanas corridas en bus, remolque largo, grúa con brazo rojo, excavadora articulada, bulldozer con dientes, motoniveladora con cuchilla central y minero con caja/ruedas mayores. Se conserva el recolor y cache tipo/color.

QA Chrome: 91 celdas renderizadas sin imágenes rotas ni errores de runtime y recolor comprobado. Se inspeccionó comparación antes/después de los tres principales, el grid completo y tamaños 160/40 px; segunda iteración refinó curvas de techo/carenado. Hay una captura `icons-v3-<tipo>.png` por cada tipo, además de `icons-grid.png` e `icons-comparison.png`. Se repitió la prueba de apariencia/mapa con los SVG nuevos. Lint/build globales antes del commit.

Calidad y diferencias: los 13 tienen detalle vectorial refinado y siluetas diferenciadas; no se declara equivalencia fotorealista/premium con las capturas originales, que no están adjuntas como imágenes en esta solicitud. Mejoras pendientes de acabado: texturas/materiales más naturales y mayor complejidad en maquinaria, especialmente excavadora, bulldozer y grader. Ningún tipo quedó con el SVG básico anterior. La grúa conserva brazo rojo fijo; el chasis responde a los siete colores, por lo que no se fuerza amarillo sobre el color elegido.

### Ajuste 1 — Repetición de ruta

Implementado el layout de tarjetas flotantes con tokens v2: panel izquierdo de 320 px, selector de vehículo con icono, Hoy/Ayer/7/30 días/rango, Mostrar, métricas 2×2 y timeline con scroll propio. Métricas acumuladas hasta el cursor (distancia GPS, velocidad máxima en km/h, tiempo en movimiento y entradas a detención), colores verde/rojo/amarillo/azul y eventos seleccionables. Los intervalos terminan en el instante de transición, sin perder un intervalo de muestreo en la duración.

Barra inferior con Gráfico/Datos/Eventos, selector Velocidad/Altitud/Ignición, reproducir/pausar/detener, x1/x2/x4/x8/x16 y slider disponible en las tres pestañas. Gráfico de área con tooltip, cursor y bandas de movimiento/detención/ignición; click en el gráfico salta al momento. Datos muestra tabla paginada Fecha/Hora, velocidad, dirección y coordenadas. Filtro extendido funcional con rango, tipo de eventos y velocidad mínima en tabla. Cambiar pestaña conserva posición/reproducción. Se conserva la cadencia anterior de reproducción por muestras (500 ms por muestra a x1).

Mapa claro OSM limitado a Replay, sin cambiar la preferencia global. Ruta azul, endpoints A/B, paradas P naranjas, alertas e ignición y punto/vehículo actual. Padding de cámara deja el recorrido fuera de las tarjetas. Se estabilizaron las capas de eventos durante el avance; anteriormente se recreaban al cambiar el callback y podían perder datos. Se retiraron props de estilo que MUI 9 propagaba al DOM en las nuevas pantallas, corrigiendo advertencias de React.

Carga nativa de posiciones/eventos conservada con Accept JSON, cancelación al cambiar la consulta/desmontar y lectura en bloques de 31 días, deduplicada por id. El rango personalizado deja de truncarse a 120 días. El selector refleja las fechas de un enlace existente; se evitó duplicar la consulta anterior al cambiar fechas. El gráfico reduce su serie a unas 2000 muestras para dibujar; los datos, métricas y ruta conservan las posiciones consultadas.

Verificación: tres pruebas unitarias de métricas, transiciones/ignición, alertas y búsqueda temporal de datos separados por 180 días. Chrome con fixtures: guardar apariencia y verla en mapa sin recargar, bloqueo de ruta para no admin, reproducción/pausa, conservación de cursor al cambiar tabs, salto por timeline, slider hasta el final y al 50%, tres variables, A/B y punto actual renderizados. Rango del 1 de mayo al 8 de octubre: seis consultas de posiciones y seis de eventos, inicio/fin completos sin truncamiento. Captura `replay-v3.png` con datos sintéticos identificados como Vehículo QA. Lint y build globales antes del commit.

**Mejora pendiente tras tres intentos:** se implementó tooltip de vehículo con nombre/fecha/velocidad/dirección, pero Chrome QA no confirmó su aparición al hacer hover aunque el punto actual sí estaba renderizado. Las tres corridas específicas fallaron por timeout; no se declara aprobado. La corrida final ejecuta explícitamente `--skip-hover` y reporta `tooltipVerified: false`; el resto conserva las aserciones y el chequeo de consola. No se oculta como prueba pasada.

**Límite de validación real:** la pestaña autenticada anterior de Miguel ya no estaba disponible; un intento de abrir el navegador integrado expiró. No se extrajeron credenciales ni se cambió el respaldo local para suplirla. Pendiente comprobar guardar apariencia en la sesión real y su persistencia tras recargar; la prueba automatizada intercepta PUT, valida preservación de atributos y actualización de Redux/mapa, sin escribir al backend real. No se envían comandos a GPS ni mensajes.

Estado final: Dispositivos implementado; 13 iconos refinados con acabado realista/premium pendiente de aprobación visual; Replay implementado con hover pendiente de confirmación. Capturas y scripts incluidos, tres commits locales, sin push/deploy/producción. E: conserva más de 5 GB libres. Los 13 untracked originales siguen protegidos.

## Cuatro ajustes adicionales — 09/10/2026

### Ajuste 2 — SVG v4 según imagen adjunta (parcial visual)

Tres iteraciones vectoriales: (1) orientación frontal izquierda, cinco gradientes independientes, ruedas con ocho radios/tuerca, espejos, defensa bicolor y eliminación completa del humano en ambas motos; (2) dibujo específico de sedán/pickup con contornos curvos y revisión de sombra; (3) cabinas comerciales biseladas y sombra más próxima al suelo. Se revisaron las capturas contra la imagen adjunta después de cada iteración. 13 tipos, 46–66 paths, viewBox 100×100, body-fill/currentColor; 91 combinaciones y recolor comprobados en Chrome/Playwright, sin errores.

**Límite visual explícito:** no se alcanzó el estilo exacto de la referencia. Sedán/pickup se acercan más en curvas, cristales y proporción frontal; caja, volteo, bus y trailer se acercan en orientación/iluminación, pero sus cabinas siguen siendo geométricas. Motos sin piloto confirmadas, pero carenado aún demasiado angular y poco volumétrico. Grúa, minero, excavadora, bulldozer y grader mantienen siluetas distinguibles, pero faltan materiales naturales, orugas más detalladas y proporciones realistas. Patrón de fallo común: modelado por caras planas produce una miniatura estilizada, y el límite de 70 paths exige curvas diseñadas manualmente para igualar la referencia. Se detiene el dibujo de cada tipo al tercer pase conforme a la regla del operador; queda pendiente decisión de Miguel sobre dibujo manual. Ninguno se declara idéntico ni visualmente aprobado.

Capturas: icons-grid-v4.png, icons-v4-<tipo>.png (13) y icons-comparison-v4.png, esta última usa la imagen real adjunta lado a lado con los nuevos SVG. Generador reproducible scripts/qa/generate-vehicles-v4.py y QA scripts/qa/icons-v4.cjs (ICONS_REFERENCE apunta al archivo de referencia). Lint/build globales antes del commit. E: 5,275,234,304 bytes, Docker revisado; no fue necesario limpiar. Working tree: puerta omitida por autorización explícita del operador; los 13 untracked originales no se tocan.

### Ajuste 3 — Tamaño por vehículo (completado; persistencia real pendiente)

Slider de cinco tamaños 0.5/0.75/1.0/1.25/1.5, etiqueta dinámica y comparación de preview normal/seleccionada a escala real. Se guarda vehicleSize numérico junto con tipo/color en el PUT nativo, preservando atributos ajenos. Normalización estricta de valores: ausente o inválido usa 1.0. Los marcadores GeoJSON incluyen el factor desde Redux; ambas capas de MapMarkers aplican 0.625 × vehicleSize. MapPositionMarkers comparte este comportamiento con mapa principal, Replay, EventPage, Emulator y mini-mapas que lo reutilicen. El cache de imagen continúa por tipo/color, sin duplicar bitmaps por tamaño.

Chrome/Playwright comprobó mover slider a 1.5, preview 180 px frente a 120 normal, PUT interceptado con vehicleSize 1.5 y atributo ajeno conservado, navegación interna al mapa sin recarga y feature visible pickup/rojo/vehicleSize=1.5; expresión de icon-size comprobada en la capa activa. Capturas ajustes-tamano-icono.png y mapa-iconos-grandes.png. Cero errores de consola/runtime. La sesión usa telemetría sintética sembrada en Redux y red interceptada; no certifica escritura real a Postgres. Se corrigió el QA para importar la URL exacta del módulo de mapa visible, usar comprobaciones síncronas y situar la cámara de la sesión sintética en CDMX (las preferencias latitude/longitude/zoom son de usuario, no attributes). Por ello no se reutilizan como evidencia las antiguas comprobaciones asíncronas del mapa. Lint/build globales verdes antes del commit. E: permanece sobre 5 GB.

### Ajuste 1 — Altitud y métricas del gráfico (completado)

Causa de la línea plana: eje Y fijado a cero para una serie con variaciones pequeñas alrededor de altitudes elevadas. Se cambió a dominio dinámico con margen basado en los valores recibidos; marcas en metros, timestamps, área azul degradada, máximos/mínimos etiquetados y lectura exacta del cursor. Tooltip conserva altitud/hora. Panel superior derecho con flechas de ascenso/descenso, acumulados y máximo/mínimo; velocidad muestra máximo/mínimo/promedio de muestras válidas, ignición ON/OFF y duración acumulada según el estado anterior de cada intervalo.

Cálculos sobre toda la telemetría consultada, no sobre la serie reducida. Se preservan extremos por bloque, bordes de huecos y transiciones de ignición; las lecturas ausentes no se convierten en cero ni generan ascensos artificiales entre huecos. Altitud cero real y valores negativos son válidos. Una ruta realmente plana seguirá siendo plana. Ascenso/descenso son sumas de diferencias consecutivas sin suavizado: el ruido GPS puede aumentar el acumulado.

Seis pruebas unitarias de Replay/gráfico aprobadas (incluye +195/-180, datos ausentes, pico/valle estrechos en 10,000 muestras, velocidad y duración ON/OFF). Chrome/Playwright verificó ruta sintética con máximo 1,845, mínimo 1,650, ascenso +195 y descenso -230; etiquetas y ticks Y superiores a 1,200 m, cursor, tres variables, reproducción/timeline y seis bloques de consulta de rango largo. Cero errores de consola/runtime. Captura replay-altitud-v2.png. El descenso de esta captura es -230 por incluir un tramo inicial de -50 más el descenso principal de -180; no se fuerza el dato de ejemplo. Datos reales de backend se usan tal cual; las capturas QA se identifican por Vehículo QA. Lint/build globales verdes antes del commit. Hover se mantiene pendiente de la fase 4 y no se declara validado aquí.

### Ajuste 4 — Revisión final de Replay (completado)

Popup nativo de MapLibre con nombre, fecha/hora, km/h y dirección; texto DOM seguro, sin HTML de atributos. La captura de hover se hace sobre el canvas y calcula la zona del icono con su tamaño configurado. Esto evita depender del pequeño círculo oculto debajo del símbolo y da prioridad al vehículo frente a paradas/eventos superpuestos. El Popup no intercepta el puntero ni se recrea en cada movimiento mientras sigue abierto; se retira al salir, mover la cámara, cambiar de posición o desmontar.

Lista explícita de eventos relevantes aplicada al timeline y marcadores: movimiento, detención, ignición y alertas (alarma, exceso de velocidad, combustible, geocercas, mantenimiento y cambio de conductor). deviceUnknown, conectividad y tipos desconocidos se excluyen. Tarjetas con dos columnas de ancho fijo, valores alineados a la izquierda, números tabulares y tamaño de fuente acotado. Selector de vehículo conserva tipo y muestra color configurado con un punto de color, además del tamaño relativo del icono. Se separaron las marcas de tiempo del eje X para evitar colisión con la etiqueta del mínimo de velocidad.

Chrome/Playwright final SIN --skip-hover: Popup confirmado con nombre/fecha/hora/velocidad/dirección, desaparición al salir y nueva aparición después de zoom/pan. Tooltip del gráfico de altitud confirmado. deviceUnknown incluido en el fixture y excluido de la pantalla; regresión de eventos comprobada. Captura replay-popup-v4.png. Script fleet-v4.cjs verifica los 13 tipos renderizados simultáneamente a 1.5× y captura mapa-13-iconos-v4.png; ambos tipos de moto se inspeccionaron sin figuras humanas. Capturas obligatorias actualizadas (altitud, grid, comparación, slider y mapa grande). Once pruebas unitarias incluidas las regresiones de geocercas aprobadas. Lint/build globales verdes antes del commit; PWA generada correctamente, sin errores de consola/runtime en Chrome QA.

### Cierre de los cuatro ajustes

| Ajuste | Estado | Evidencia / límite |
| --- | --- | --- |
| 2 · Iconos | Parcial visual tras tres pases | 91 celdas, 13 capturas individuales, comparación con referencia real; sin piloto en motos. No igualan el acabado exacto solicitado. |
| 3 · Tamaño | Implementado y verificado con sesión sintética | Factor 1.5 visible sin recargar; PUT interceptado conserva atributos. Pendiente confirmar escritura/recarga con Miguel. |
| 1 · Altitud | Implementado y verificado | Eje dinámico, máximo/mínimo, ascenso/descenso, cursor y tooltip; estadísticas sobre todos los datos válidos. |
| 4 · Replay | Implementado y verificado | Hover Popup tras zoom/pan, filtrado, métricas y selector con color/tamaño. |

Local disponible en http://localhost:3001. Último chequeo: /api/server en 18082, /api/crm/health en 8090 y frontend en 3001 responden 200. Vite apunta a 127.0.0.1:18082 (HTTP/WebSocket), sin usar el túnel 8082; sidecar DRY_RUN=true. E: 5,275,234,304 bytes libres, sin limpieza Docker ni cambios a openintel-*.

Pendiente con sesión real de Miguel: guardar vehicleSize en un dispositivo, recargar y confirmar persistencia en Traccar; revisar altitud y acumulados con su recorrido real y aprobar el aspecto visual de cada icono. El QA usa red interceptada y telemetría sintética explícita, sin escrituras al backend real. No se afirma inspección de paneles DevTools externos. La diferencia visual respecto de la referencia queda abierta según la regla de tres iteraciones; Miguel decide si se dibujan manualmente los tipos pendientes.

Cuatro commits locales separados, sin squash de los cambios anteriores, sin push, deploy ni acceso a producción. Primeros tres: 1d299023 (iconos), 39f4247c (tamaño), 6f67988e (altitud); el cuarto contiene este cierre y la revisión de Replay. Escaneo de secretos del diff de esta corrida: sin secretos detectados. El único hallazgo del patrón IPv4 es la dirección loopback local del entorno de desarrollo documentada arriba; se revisó y no es una credencial. Los 13 untracked originales permanecen intactos; puerta omitida por autorización explícita del operador, no working tree limpio.

## Refactor V3 — 10 de octubre de 2026

Base: 5d971c86, rama refactor-v2-integral. Los 13 documentos/untracked originales se preservan: puerta omitida por autorización explícita del operador. E: 5,275,758,592 bytes; docker system df revisado, sin podas ni cambios a openintel-*.

### Tarea 1 — Pack SVG premium v5: completada

19 SVG adjuntos importados en vehicles/v3; 13 tipos activos y seis adicionales conservados. Todos son vectores sin imágenes embebidas ni scripts. El pack utiliza clases de color plano y cinco tonos de carrocería, con grupos independientes para cristales, ruedas y detalles. Se identifica body-fill/currentColor y se recolorean los cinco tonos conservando sus relaciones de iluminación. Los datos geométricos de todos los paths permanecen idénticos; se añade margen cuadrado al viewBox para evitar deformación en el raster del mapa. El manifest registra SHA256 de los originales.

El cargador central usa v3 y los identificadores MapLibre vehicle-v3 evitan reutilizar imágenes antiguas en caché. v2/v4 archivados en _old/v2-v4. Preview con 91 combinaciones. Chrome QA verifica 13 tipos simultáneos, cambio de color/tamaño desde el modal hasta Redux/mapa sin recargar y conservación de atributos. Red interceptada explícitamente: cero escrituras reales. Capturas icons-v5-grid.png, icons-v5-mapa.png, icons-v5-comparison.png. Comparación con la paleta original verifica equivalencia de geometría y tonos; no se dibujaron siluetas nuevas. Pendiente aprobación visual y persistencia real con la sesión de Miguel.

Validación: lint global y build/PWA verdes antes del commit (confirmados en registro de ejecución).

### Tarea 2 — VL110C — Reporte de altitud

Implementación frontend completada; recuperación de altitud del dispositivo pendiente de captura del paquete/firmware. Se excluyen 0, null, undefined y valores no numéricos. Con menos de dos lecturas se muestra «Este dispositivo no reporta datos de altitud.»; la ruta y sus otras variables siguen disponibles. Los mismos valores inválidos se excluyen de máximo/mínimo y ascenso/descenso; no se acumulan desniveles atravesando huecos sin lectura. Elevaciones negativas siguen siendo válidas. Esta regla de V3 reemplaza expresamente la anterior que admitía cero.

#### Dispositivos afectados

Consulta local readonly de los últimos 30 días, ejecutada el 10 de octubre (ventana móvil; las cifras cambian con NOW()):

| Dispositivo | Protocolo | Posiciones | Altitud no cero | GPS válido | Rango |
| --- | --- | ---: | ---: | ---: | --- |
| VT900 PRUEBA | meiligao | 15,836 | 15,436 | 15,236 | 0–1,799 m |
| MOTO DT150 | gt06 | 17,726 | 0 | 17,031 | 0–0 m |
| NUEVO | Sin posiciones recientes | 0 | 0 | 0 | Sin datos |

Ninguna posición reciente contiene attributes.altitude. La columna model de MOTO DT150 está vacía: su asociación física al VL110C procede del operador, no de identificación automática en DB. No son todas posiciones LBS: hay más de 17 mil fixes GPS válidos con altitud cero. La DB ya almacena ceros; el gráfico no perdió elevaciones existentes. Las consultas GET /api/positions para ids 1 y 263 devolvieron 401 sin sesión: comparación API real pendiente con Miguel; QA visual usa respuestas sintéticas declaradas.

#### Causa raíz y solución de backend

El [decoder GT06 de Traccar 6.15.3](https://github.com/traccar/traccar/blob/v6.15.3/src/main/java/org/traccar/protocol/Gt06ProtocolDecoder.java) no contiene asignación de altitude; decodeGps lee coordenadas, velocidad, rumbo y validez. Esto explica que esta cadena de ingestión no produzca elevación. Sin un paquete original y su especificación no se puede distinguir si el firmware omite altitud o la transmite en una extensión no soportada. No se diagnostica firmware viejo ni falta de fix 3D sin evidencia. [Keys.java 6.15.3](https://github.com/traccar/traccar/blob/v6.15.3/src/main/java/org/traccar/config/Keys.java) no define gt06.altitude: no se recomienda ni se añade esa clave.

Leer tc_positions desde sidecar devolvería los mismos ceros; attributes.altitude tampoco está disponible. No se fabrican elevaciones ni se sustituye GPS por datos de terreno. Próximo paso técnico: obtener firmware/modelo y una trama GT06 de ese equipo, contrastarla con el documento del fabricante y proponer decoder solo si existe el campo transmitido.

#### Configuración recomendada y comandos SMS

No se cambia configuración Traccar. El [manual oficial VL110C V1.1](https://www.jimiiot.com/wp-content/uploads/2024/11/VL110C-User-Manual-V1.1.pdf) sirve para identificar el equipo. No se ha confirmado en documentación específica de ese firmware la sintaxis WHERE# (posición), STATUS# (estado) o CONFIG# (configuración) sugerida por el operador; quedan como comandos por verificar con fabricante/distribuidor. No se envió ningún SMS. La [API oficial Jimi IoT](https://sp.jimiiot.com/api.html) incluye STATUS# como ejemplo general, que no prueba compatibilidad de todos los firmwares VL110C.

#### Lecturas de producción autorizadas

find de *gt06*/*Gt06* no encontró archivos sueltos; esto no inspecciona clases dentro del JAR. Lectura filtrada de /opt/traccar/conf/traccar.xml denegada por permisos. No se usó sudo ni se amplió la lista autorizada. Pendiente verificar los filtros efectivos con el operador. Sin cambios de producción.

#### Validación

Cuatro pruebas de chartData pasan, incluidos ceros, negativos, faltantes y acumulados. Chrome sin errores confirma gráfica con 1,650–1,845 m y ascenso +195 m; segundo escenario con ceros muestra mensaje sin gráfica engañosa. Capturas replay-altitud-valida.png y replay-sin-altitud.png. Lint/build verdes antes del commit. QA sintético; cero escrituras reales.

### Tarea 3 — Reportes V2: completada

Sidebar interno de 240 px con título H2, iconos de 20 px, separación de 4 px y estados seleccionados/hover definidos en tokens. SectionLayout/SectionMenu compartidos incluyen drawer móvil y navegación por enlace. Eventos, Geocercas y Viajes usan encabezado con subtítulo y acción «Consultar reporte» conectada al formulario real, filtros en Card V2 con sombra sm y tablas en Card V2. Se conservan consulta, selección de columnas, exportaciones y acciones de mapa/ruta existentes. Eventos muestra Mapa, Dispositivo, Hora ajustada, Tipo, Dirección Calle y Datos por defecto; las columnas opcionales siguen disponibles.

Durante revisión visual se corrigió la etiqueta superpuesta en SelectField cuando ya hay chips seleccionados. EmptyState conserva ilustración SVG inline. Chrome confirma tres pantallas sin errores, sidebar de 240 px, consulta desde encabezado con rango en URL y filas de eventos, más apertura del menú móvil a 390 px. Capturas reportes-eventos-v3.png, reportes-geocercas-v3.png y reportes-viajes-v3.png. Datos interceptados declarados, sin escrituras reales. Lint/build/PWA verdes antes del commit.

### Tarea 4 — Ajustes V2: completada

Cuenta, Dispositivos y Usuarios usan SectionLayout/SectionMenu, sidebar de 240 px y visibilidad de administración conservada. Cuenta mantiene avatar grande, badges y tarjetas apiladas separadas 32 px, con botones outline para perfil/contraseña y grillas consistentes. Dispositivos incorpora el subtítulo solicitado, previews del pack y modal V2 con acciones persistentes en el pie; se conservan tipo/color/tamaño y guardado combinado con atributos existentes. Usuarios mantiene encabezado con + Nuevo usuario, filtros en tarjeta con chips, DataTable V2 y WizardStepper V2 en el modal. Se centralizaron colores de estas vistas, badges, estados vacíos y sombras de selección en tokens; sin hexadecimales hardcodeados en los componentes afectados de Ajustes.

Chrome verifica las tres páginas, apertura del wizard, cambio de filtro enviado a la API y ocultación de opciones de administración para usuario no administrador. Capturas ajustes-cuenta-v3.png, ajustes-dispositivos-v3.png, ajustes-usuarios-v3.png; adicional ajustes-usuarios-wizard-v3.png. Capturas históricas de apariencia/mapa/Replay actualizadas por la regresión final para reflejar el nuevo pack. Datos sintéticos y requests interceptados declarados; cero escrituras al backend real.

Regresión final-v5.cjs --replay aprobada: apariencia guardada por PUT interceptado conservando atributos, factor 1.5 aplicado en mapa sin recargar, gráficos y tooltip de altitud, Popup con vehículo/fecha/velocidad/dirección tras zoom/pan, filtrado deviceUnknown y consulta larga dividida en seis rangos. Ocho pruebas unitarias de altitud/geocercas aprobadas, además de las verificaciones previas de navegación. Lint global con cero warnings y build/PWA verdes antes del cuarto commit.

### Cierre V3

| Tarea | Estado | Evidencia / pendiente |
| --- | --- | --- |
| 1 · Pack premium | Completada | 19 SVG importados; 13 tipos × 7 colores; formas originales conservadas, recolor y mapa verificados. |
| 2 · Altitud | Frontend completado; diagnóstico de ingestión documentado | Gráfico válido y mensaje sin altitud. Recuperar elevación GT06 requiere trama/firmware; no hay altitud alternativa en DB. |
| 3 · Reportes | Completada | Tres vistas V2, consulta desde encabezado y navegación móvil verificadas. |
| 4 · Ajustes | Completada | Tres páginas, roles, modal de apariencia y wizard verificados. |

Commits previos de esta corrida: cf06fe5d (iconos), 47d5484a (altitud), f86b1642 (Reportes); el cuarto contiene Ajustes y este cierre. Cuatro commits separados en refactor-v2-integral. Sin push, deploy ni cambios de producción. Lecturas remotas limitadas a las dos consultas autorizadas; la configuración no pudo leerse por permisos.

Entorno final disponible en http://localhost:3001: frontend /, Traccar :18082/api/server y sidecar :8090/api/crm/health devuelven 200. Vite activo usa 127.0.0.1:18082 para HTTP/WebSocket, sin túnel 8082; el archivo histórico .bak no es configuración activa. E: 5,275,758,592 bytes libres al cierre; sin podas Docker, sin cambios a openintel-*. Los 13 untracked originales permanecen fuera de los commits.

Pendiente con sesión real de Miguel: aprobación visual del pack, persistencia de apariencia al recargar y comparación autenticada de /api/positions (el GET sin sesión devuelve 401). No se presenta el QA interceptado como validación de datos reales. Para VL110C: confirmar modelo/firmware, obtener trama GPS original y revisar filtros efectivos con el operador; SMS WHERE#/STATUS#/CONFIG# requieren confirmación de compatibilidad del firmware. No se inventan valores de altitud ni se recomienda una key inexistente.

Escaneo de secretos del diff completo desde 5d971c86: sin claves privadas, JWT ni credenciales detectadas. El único hallazgo IPv4 es loopback local en este reporte, revisado como no secreto. Guards del sidecar confirmados: DRY_RUN=true y Evolution inaccesible en 127.0.0.1:1.

## Hardening pre-deploy — 10 de octubre de 2026

Base b42916b8; rama refactor-v2-integral. Orden: gateway → kill switch → BFF. Solo local, sin push/deploy ni acceso a producción. Los 13 untracked originales se preservan; puerta omitida por autorización explícita del operador. E: 5,275,758,592 bytes; Docker revisado sin podas.

### Tarea 1 — Gateway de comandos

Handler obligatorio mantiene validaciones de dispositivo, estado online, política por usuario/dispositivo, tipos soportados y atributos. Clientes no pueden enviar comandos avanzados; ADMIN/MANAGER autorizados siguen sujetos a permisos del dispositivo y flags readonly/limitCommands. apn/server solo pasan si Traccar los declara soportados. Historial registra nombre e id del cliente validado, nunca identidad del body.

Nuevo servicio autentica por SERVICE_ADMIN_EMAIL/SERVICE_ADMIN_PASSWORD, mantiene JSESSIONID en memoria durante seis horas y renueva ante 401. Login simultáneo deduplicado; errores de transporte no se reintentan para evitar comandos duplicados. Servicio configurado inválido falla cerrado. Si falta configuración, fallback temporal a credencial del cliente validado, con advertencia sin secretos. Pendiente SOLO para producción: Miguel crea service@vigilateh.local como administrador y guarda contraseña aleatoria en su gestor; no se creó usuario ni se generó/copió ninguna credencial de producción.

Plantilla deploy/nginx/commands-gateway.conf intercepta exactamente /api/commands/send. No aplicada: el cierre del acceso directo público requiere ese routing y Traccar ligado a loopback en el deploy posterior. Local Vite ya enruta esa ruta al sidecar.

Diez tests backend pasan: anónimo, cliente avanzado, dispositivo ajeno/offline, comandos permitidos, identidad del historial, servicio/cache/refresh/fallback y errores. Chrome ejecutó POST contra el handler real con upstream/DB aislados: 403 y auditoría confirmados. Captura gateway-commands-403.png; cero comandos a GPS reales. Lint/build/PWA verdes antes del commit.

### Tarea 3 — Kill switch certificado

Inspección previa en Chrome: modal existente presente, pero sin confirmación escrita ni título requerido. Se completó el diálogo con overlay oscuro/blur, tarjeta de 480 px/radio 16/sombra lg, icono rojo de 48 px, explicación de conservación de GPS/historial, campo CONFIRMAR y botón rojo deshabilitado hasta coincidencia exacta. Reactivación comparte layout, botón verde y ningún campo de confirmación. No se ejecutaron suspensiones reales.

QA Chrome verifica apertura, bloqueo/desbloqueo de confirmación, cancelación y reactivación. Inspección visual de capturas killswitch-suspend.png, killswitch-reactivar.png y killswitch-mobile.png: ancho de 375 px sin desbordar el modal. Fixture explícito con red interceptada; cero escrituras reales. Diez tests backend y lint/build/PWA verdes antes del commit.

### Tarea 2 — BFF y revocación global: completada en local

```text
LOCAL
Chrome → Vite :3001
          /api/* + /api/socket → Sidecar :8090 (BFF)
                                  ├─ identidad Traccar, cache 60 s
                                  ├─ epoch DB + huella SHA256 de sesión
                                  ├─ políticas billing/commands/admin/account/video/geofences
                                  └─ proxy REST/WS → Traccar local :18082
                                  DB → vigilateh-local-pg / traccar_local

DESTINO FUTURO (plantillas, no aplicado)
Cliente → HTTPS Nginx :443
            ├─ /api/* → Sidecar :8090 → Traccar :8082 privado
            ├─ WS /api/socket → Sidecar → Traccar
            └─ / → estáticos Traccar :8082 privado
```

Vite ahora envía **toda** `/api` al sidecar, incluido WebSocket; no utiliza el túnel SSH 8082. El BFF autentica antes de parsers/handlers y antes del upgrade. Rutas públicas exactas: GET/HEAD `/api/server`, `/api/health`, `/api/crm/health`, `/api/billing/health`; POST `/api/session` y `/api/billing/auth/check`. GET `/api/session` exige credencial Traccar válida y valida el vínculo de revocación. DELETE de sesión está protegido. No se exceptúan prefijos arbitrarios `/session/*`. Nombres de rutas con otra capitalización tampoco evitan la autenticación.

Handlers específicos conservan sus políticas; endpoints nativos restantes se proxifican con la credencial del cliente y Traccar conserva su autorización por recurso. El servicio administrador se usa exclusivamente en el gateway de comandos. Proxy REST transmite cuerpos no parseados y respuestas sin buffering, preserva Host/Content-Type y utiliza la API `on.proxyReq/proxyRes/error` de HPM 3. Subidas nativas no pasan por el límite JSON de 32 KiB de los handlers propios. Nginx limita cuerpos a 10 MiB; BFF rechaza Content-Length superior, y el límite de cuerpos chunked depende del Nginx futuro. Timeouts de streaming/WS 3600 s. Errores upstream/DB de autenticación → 503, transporte del proxy → 502; nunca se convierten en una identidad válida.

Migración 007 aplicada **solo en la DB local**, idempotente: `tc_session_revocations` y `tc_bff_sessions`. Guarda huellas SHA256 de credenciales, nunca JSESSIONID/token en claro. Las huellas expiran en 30 días y se purgan al arranque/diariamente. Login explícito crea vínculo con epoch actual y cookies HttpOnly/SameSite=Lax, Secure en producción. Sin epoch, los endpoints privados dan 401, incluso con cookie Traccar válida.

Revocar incrementa epoch, actualiza exclusivamente la huella del solicitante y audita usuario/IP/user-agent en una transacción. Una comprobación de epoch dentro del UPDATE impide que una revocación concurrente de la sesión perdedora la vuelva a habilitar. Se cierran ambos extremos de **todas** las WS locales del usuario, incluida la actual. No se escribe una respuesta HTTP en una conexión WS ya establecida. Los sockets de otra instancia se revalidan cada 15 s. El solicitante recibe la cookie nueva y reconecta automáticamente en 5 s; otra sesión recibe 401 `session_revoked`. El observador global cubre también llamadas fetch que no usan fetchOrThrow: muestra modal y redirige al login tras 3 s. Cuenta dispone de confirmación «Cerrar otras sesiones», toast de éxito y aviso de hasta 60 s.

**Defensa adicional respecto al pseudocódigo:** no basta comparar el entero de una cookie manipulable. Su vínculo servidor con la credencial impide que B borre o falsifique `vigilateh_epoch`, o consulte GET `/api/session`, para recuperar acceso. Bootstrap de sesiones anteriores al BFF solo permitido en epoch 0; después de la primera revocación una sesión desconocida necesita un login explícito. Rotación inesperada de JSESSIONID fuera del login falla cerrada y requiere autenticación nuevamente.

#### Verificación y evidencias

- 15 tests backend pasan: autorización/roles/auditoría/comandos/servicio, epochs faltantes/viejos/falsificados, bootstrap, cookies duplicadas, métodos públicos, revocación concurrente, upgrade rechazado y cierre/reconexión WS, DB/Traccar caídos, Origin inválido, usuario deshabilitado. Fixtures ejecutan HTTP/WS reales con DB/upstream aislados.
- Proxy: XLSX fixture idéntico byte a byte y abierto con ExcelJS; playlist HLS entrega el primer fragmento antes del final, segmento conserva tipo; subidas binarias/JSON/multipart de 70 KiB preservan longitud y SHA256. Patrones anidados en URL no pasan por glob ni tumban el proxy.
- **Chrome real contra Traccar 6.15.3 local y Postgres restaurado**, sin interceptar API/WS: dos contextos incógnitos del mismo usuario temporal. A revoca → dos WS cerradas; B → 401, modal y login; A → 200 y nueva WS con frames en **5,730 ms**, dentro de 60 s. REST devices retorna el vehículo temporal creado por Traccar. Credencial temporal aleatoria solo en memoria, sin mostrarla ni guardarla.
- Replay obtiene 30 posiciones por `/api/positions`, carga gráfico y reproduce. La telemetría se creó expresamente como **sintética en la DB local**, no se presenta como recorrido GPS real. XLSX nativo `/api/reports/route`: HTTP 200, 10,627 bytes, una hoja/38 filas, abierto con ExcelJS. Video admin muestra «Sin dispositivos configurados»/«Sin señal», sin simular cámara disponible. Cero errores pageerror en Chrome. Usuario, dispositivo, permisos, posiciones y registros QA eliminados; comprobación SQL final: cero usuarios `hardening-%@example.test` y cero dispositivos `qa-%`.
- Capturas inspeccionadas: `bff-revocacion-2-navegadores.png`, `bff-ws-reconecta.png`, `bff-proxy-rest.png`, `bff-descarga-xlsx.png`; extras `bff-replay.png`, `bff-video-sin-camara.png`. Resultados en `docs/screenshots/refactor-v2-extra/bff-local-results.json`.
- 12 pruebas de regresión de altitud, geocercas y Replay aprobadas. Lint global cero warnings y build/PWA verdes. `nginx -t` de las tres plantillas juntas aprobado con nginx:1.28-alpine, contenedor efímero sin red/puertos; no se tocó Nginx real. Node 20 del sidecar importa BFF correctamente. Dockerfile instala versiones del lockfile mediante npm ci.

#### Alcance y límites actuales

- Cubre peticiones REST privadas `/api/*` y upgrades/conexiones `/api/socket` **que pasan por el BFF**. Las rutas públicas anteriores mantienen su función. Estáticos y servicios ajenos a `/api` quedan fuera.
- Acceso directo a Traccar evita el BFF. En local :18082 se mantiene para diagnóstico; en el deploy debe quedar en loopback/red privada y verificarse externamente. Nginx de producción y cuenta de servicio siguen pendientes. No se afirma que el bypass público productivo esté cerrado por este trabajo local.
- Sesiones previas sin epoch: siguiente login establece cookies; GET session puede migrar una credencial válida solo mientras epoch sea 0. La revocación no invalida sesiones dentro del Traccar privado; impide utilizarlas a través del BFF.
- Certificado login por contraseña. OpenID, enlace de token y clientes externos sin cookie epoch no están certificados ni exceptuados: necesitan un flujo de autenticación BFF compatible antes de habilitarlos. No hay bypass para esos modos.
- Video continúa como integración futura: no existe cámara configurada; playlist/segmentos probados con fixture, no con DVR/cámara real. Compatibilidad HLS autenticada con una cámara y HTTPS deben comprobarse cuando exista hardware.
- Si sidecar/DB falla, API protegida falla cerrada; no hay fallback hacia Traccar. En varias réplicas, cierre WS no local puede tardar hasta el barrido de 15 s; revocación REST consulta DB en cada petición. Cache de identidad/roles hasta 60 s; disabled y epoch se consultan siempre en DB. Límite 10 WS/usuario por proceso y 10 logins/IP/minuto por proceso; despliegues múltiples requieren límites coordinados de borde.
- `npm audit` sidecar informa 3 altas por la cadena HPM → micromatch → braces. [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm) afecta braces ≤3.0.3 y no tiene parche publicado al revisar. Configuración BFF usa filtro fijo `/` por defecto, sin patrones glob del cliente: inferencia de no exposición de esa ruta vulnerable, respaldada por revisión del código instalado y prueba de URL anidada. La dependencia sigue afectada; requiere revisión/aceptación antes del deploy. No se degradó HPM a 0.2.0 con audit fix --force. Advertencia util._extend de http-proxy en Node actual no afecta los checks.

### Cierre del hardening

| Tarea | Estado local | Commit |
| --- | --- | --- |
| 1 · Gateway | Completada, tests/lint/build y Chrome 403 | e63df77d |
| 3 · Kill switch | Certificado suspensión/reactivación y 375 px | 40e3d2eb |
| 2 · BFF | Completada, revocación REST/WS y proxy verificados | Tercer commit de esta corrida |

Orden futuro obligatorio: **sidecar actualizado + migración → health/login/epoch verificados → Nginx → smoke exhaustivo**. Rollback inmediato por fase documentado en `DEPLOY-ROLLBACK-20261010.md`; el rollback a proxy directo pierde la revocación BFF, no equivale a la protección nueva. Nada de estos pasos se ejecutó en producción.

Entorno disponible en http://localhost:3001. E: permanece en 5,275,758,592 bytes tras pruebas/build, por encima de la puerta de 5 GB; sin podas Docker ni cambios a openintel-*. Guards de notificaciones locales conservados (DRY_RUN y Evolution inaccesible); no se enviaron comandos ni se suspendieron cuentas reales. Los 13 untracked originales siguen fuera de los commits. Sin push ni deploy.

Escaneo del diff completo desde b42916b8 antes del tercer commit: sin claves privadas, JWT, teléfonos ni credenciales literales detectadas; 12 coincidencias IPv4 revisadas, todas loopback o binding local de servidor/fixtures. No hay credenciales de QA en archivos/capturas. Smoke final tras reiniciar el sidecar con el código final: `/api/health` 200, `/api/server` 200, `/api/devices` sin cookie 401, frontend 200. El merge de Set-Cookie del proxy también tiene prueba explícita para conservar simultáneamente JSESSIONID y epoch.

## Cuentas espejo y ayuda — 2026-10-10

Base 45825c10, rama refactor-v2-integral. Solo local, sin push/deploy/producción. Se preservan los 13 untracked originales: puerta omitida por autorización explícita del operador. E: 5,275,758,592 bytes; Docker revisado, sin podas ni cambios a openintel-*.

### Tarea 1 — Conectar compartir

StatusCard (menú e icono directo), menú por vehículo y botón inferior de DeviceList abren un único MirrorShareModal. La ficha preselecciona su vehículo; los checkboxes de lista permiten seleccionar varias unidades sin perder la selección del vehículo para el mapa. Se conserva Google Maps, Apple Maps, geocercas y eliminar. No quedan navegaciones a la antigua pantalla de share en estos controles ni share nativo.

Este primer commit incorpora el formulario común (referencia, vehículos/grupos, duración, permisos y resultado), conectado al contrato `/api/mirror/create`; el backend y el historial se completan en la Tarea 2 de la misma entrega. Lint con cero warnings y build/PWA verdes antes del commit. La validación integral en navegador corresponde al cierre de la Tarea 2.

### Tarea 2 — Cuentas espejo completas

Migración 008 aplicada solo a `traccar_local`: tokens, dispositivos, grupos y accesos con índices y cascadas. Creación transaccional con 24 bytes aleatorios (48 caracteres hex), alcance validado por sesión Traccar y grupos descendientes. Se guarda una selección fija de dispositivos; añadir después un vehículo al grupo no amplía automáticamente un enlace ya emitido. Cada consulta pública comprueba vigencia/revocación/estado del creador y sus permisos directos o heredados por grupo actuales. Solo el creador puede listar y revocar; no hay excepción para administradores ajenos.

| Endpoint | Autenticación y contrato |
| --- | --- |
| POST `/api/mirror/create` | Sesión + epoch. `{referenceName, vehicleIds, groupIds, expiresAt, permissions}` → 201 con `{id, token, url, expiresAt, permissions, vehicleCount, groupCount, creatorName}`. Selección de 1–100 vehículos; nombre hasta 160 caracteres, vigencia futura hasta 366 días. |
| GET `/api/mirror/list` | Sesión + epoch. Últimos 500 enlaces del creador, fecha descendente; estado, cantidades, creador, clics/accesos y lastAccess. |
| POST `/api/mirror/:token/revoke` | Sesión + epoch y propiedad → `{success:true}`; idempotente, fecha de revocación conservada. |
| GET `/api/mirror/:token/public` | Capacidad pública, sin sesión/epoch. Referencia, creador, vigencia, permisos, grupos y dispositivos con posición actual. Token inválido/revocado/expirado → 404 con código específico. Registra IP/user-agent y token_id, nunca el bearer en logs. |
| GET `/api/mirror/:token/positions` | Capacidad pública + deviceId incluido y accesible. Sin showHistory, solo última posición; solicitar rango → 403. Con permiso, from/to obligatorios, hasta 7 días/10,000 posiciones. |
| GET `/api/mirror/:token/events` | Capacidad pública + showEvents + deviceId incluido. from/to, hasta 7 días/1,000 eventos. Sin permiso → 403. |

Solo GET de esas tres rutas públicas con token de formato exacto evita el middleware epoch; create/list/revoke y cualquier otro sufijo siguen protegidos. No se habilita API nativa ni WS para un token espejo. Los enlaces son siempre de lectura: la UI conserva la casilla recomendada bloqueada y el backend fuerza readonly=true incluso si el body solicita false. Ningún permiso espejo habilita comandos ni modificaciones.

URL local del contrato: `http://localhost:3001/mirror/:token`. Configuración `PUBLIC_ORIGIN` permite el origen definitivo; para el futuro despliegue usar `https://vigilateh.duckdns.org`, no publicar enlaces de localhost. Sin configuración se usa el origen de la petición. No se escriben bearer reales en este reporte ni en logs; capturas del resultado ocultan la URL sensible.

**Fix de reapertura:** `/mirror/:token` es hermana de `/login`, fuera de App. Carga directamente public con credentials=omit, no `/api/session`, no Redux de vehículos autenticados, ni CachingController/SocketController. Token en URL y sessionStorage como contexto; cada carga/refresh vuelve a validar servidor. Mapa MapLibre independiente con iconos normales/tamaño configurado, panel de vehículos y footer. Polling público cada 10 s, expiración en pantalla y metadato no-referrer. Replay simplificado usa exclusivamente positions del token, gráfica/playback y selector de variable; eventos solo si se autorizan.

Modal de dos columnas con creación e historial filtrable; actualiza cada 30 s y tras crear/revocar, muestra avatar, estado/tiempo restante, cantidades y accesos. Copiar, WhatsApp (solo abre enlace para elegir destinatario), Ver como cliente y confirmación de revocación. «Clics» contabiliza requests public, incluidos sondeos; no equivale a visitantes únicos.

Verificación: 17 tests backend aprobados, incluyendo anónimo 401, alcance ajeno 403, persistencia, grupos, acceso repetido sin cookies, filtrado de atributos, fechas UTC, expiración/revocación, permisos de historial/eventos y aislamiento del BFF. Chrome real con cliente temporal en Traccar/Postgres local: compartir desde selección, creación 201, historial/accesos, mapa público con marcador, recargas repetidas, contexto incógnito cerrado/reabierto sin cookies/login, cero llamadas /api/session, API nativa 401, Replay público con datos sintéticos locales, eventos autorizados, revocar y expiración. No se simula una espera de una hora: la reapertura se probó sin sesión de navegador; validez temporal cubierta con expiración en DB y tests.

Capturas: mirror-modal-crear.png, mirror-historial.png (URL sensible oculta), mirror-vista-publica.png, mirror-revocado.png, mirror-expirado.png. Usuario/vehículo/posiciones/tokens/accesos temporales eliminados por cascada al cerrar QA. Lint cero warnings y build/PWA verdes antes del segundo commit.

Límites: selección de grupo fija al emitir, autorización pública actual basada en permisos directos/grupos (no delegación implícita a usuarios gestionados); rangos y límites indicados, reducir el período si se alcanza el máximo. Ante revocación, el próximo GET falla; una vista abierta sondea cada 10 s. Datos ya vistos/descargados no pueden recuperarse del tercero. Antes del deploy revisar `PUBLIC_ORIGIN`, HTTPS y redacción de `/mirror/:token` y `/api/mirror/:token/*` en logs del proxy/observabilidad, dado que el enlace es una credencial bearer. No se modificó ninguna infraestructura productiva.

### Tarea 3 — Ayuda flotante

HelpWidget montado en App, fuera de Outlet: persiste entre secciones autenticadas y no se monta en login ni en la vista pública espejo. FAB 56/48 px con token primario v2, rotación de 200 ms y X; panel opaco 380 × 520 en escritorio y bottom sheet de 85dvh a 375 px. Sin backdrop ni cierre al hacer clic fuera: se comprobó que el zoom del mapa responde mientras el panel está abierto. Cierra por X/FAB/Esc, devuelve foco al FAB y recuerda estado en sessionStorage; al abrir enfoca el buscador.

Fuse.js busca títulos, respuestas y keywords, normaliza acentos/mayúsculas, tolera errores y resalta coincidencias con debounce de 150 ms. Siete categorías, una abierta a la vez, preguntas en acordeón, votos locales de utilidad y escalamiento tras voto negativo. Soporte permanece al pie, abre WhatsApp al número público indicado por Miguel y prellena usuario/sección; horario lunes–sábado 9–18 en America/Mexico_City y mensaje distinto fuera de horario. Se verificó el destino interceptando solo la navegación externa de WhatsApp; no se enviaron mensajes.

Incidencia encontrada y corregida: el selector anidado `input::placeholder` dentro de sx activaba un TypeError en el prefixer Stylis al abrir el panel, capturado por el ErrorBoundary de React (no emitía pageerror). La regla se trasladó a HelpWidget.css; no se deshabilitó el prefixer ni se cambió el tema global. Existe un reporte coincidente en el [proyecto del plugin Stylis](https://github.com/styled-components/stylis-plugin-rtl/issues/46); el diagnóstico y la corrección se comprobaron en este entorno local.

Verificación: 14 tests frontend/utilidades (incluye búsqueda con acentos/typos, horario y regresiones previas), 17 backend, lint global cero warnings y build/PWA verdes. Chrome real: apertura, búsqueda «cortar motor», resaltado, pregunta/voto negativo, soporte, cero resultados, mapa interactivo, cierre y foco con Esc, persistencia al recargar/navegar, login oculto y dimensiones móviles. Capturas inspeccionadas: help-fab-cerrado.png, help-panel-abierto.png, help-busqueda.png, help-acordeon-abierto.png, help-mobile.png.

**Contenido pendiente:** se generaron 34 preguntas en las siete categorías con respuestas `[Contenido pendiente — Miguel editará]`. El adjunto menciona una «spec original» con una lista completa de preguntas y una referencia visual adicional, pero esos materiales no están entre los adjuntos disponibles/localizados. Los títulos propuestos quedan pendientes de cotejo con esa lista; no se afirma haber replicado contenido o imagen ausentes. Miguel debe completar/revisar las respuestas antes de usarlas como ayuda operativa. Los votos son estado local del componente, no analítica persistida en servidor.

### Cierre de esta entrega

| Tarea | Estado | Commit local |
| --- | --- | --- |
| 1 · Compartir | Completada y entradas verificadas en Chrome | ad2ace39 |
| 2 · Cuentas espejo | Completada, reapertura sin sesión y revocación/expiración verificadas | 87d66600 |
| 3 · Widget | Implementado y verificado; contenido editorial pendiente | Tercer commit de esta entrega |

Entorno de revisión: http://localhost:3001. Traccar local :18082; Vite envía toda API al sidecar :8090, que proxifica el Traccar local; no usa el túnel SSH 8082. DB aislada traccar_local. Ninguna prueba envió comandos reales ni modificó cuentas reales. Las diez capturas requeridas están en docs/screenshots/refactor-v2-extra. Los 13 untracked originales permanecen fuera de staging/commits. Sin push, sin deploy, sin producción.

Regresión final completa en Chrome aprobada (espejos + ayuda), más prueba de teclado Tab/Enter en acordeones. SQL posterior a la limpieza: cero usuarios QA y cero dispositivos QA. Smoke: frontend, /api/server y /api/crm/health → 200; /api/devices anónimo → 401. E: 5,275,758,592 bytes, sin caer bajo 5 GB. Escaneo del diff desde 45825c10: sin claves privadas, JWT ni credenciales literales; tres coincidencias IPv4 revisadas, todas loopback de fixtures/QA. El teléfono de soporte es el número público provisto por el operador. Instalación de Fuse sin actualizaciones forzadas: npm informa 10 vulnerabilidades en el árbol frontend (1 baja, 3 moderadas, 6 altas); su evaluación/actualización queda pendiente, junto con las dependencias del sidecar ya documentadas, antes de desplegar.

## Pendientes finales y WhatsApp — 2026-10-10

Base a033f0f2; misma rama, solo local. Los 13 untracked originales siguen protegidos. E: 5,275,758,592 bytes antes de checks; Docker revisado sin podas. Cuatro commits separados en orden tiles → ayuda → WhatsApp → revisión npm. Sin push/deploy/producción.

### Tarea 1 — Tiles espejo

Causa: MirrorMap imponía OSM raster independientemente del proveedor principal; MirrorViewPage imponía no-referrer para proteger el bearer. OSM exige Referer válido en navegadores según su [política oficial](https://operations.osmfoundation.org/policies/tiles/). Se extrajo sin cambiar el catálogo el constructor puro buildMapStyles, usado tanto por useMapStyles como por MirrorMap. El espejo resuelve map/activeMapStyles y claves públicas desde el ServerProvider existente (/api/server), sin pedir sesión ni exponer credenciales de Evolution. Este servidor local no configura map ni claves propias: se conserva el default principal LocationIQ Streets. Preferencias personales/localStorage del creador no se publican. Google con protocolo propietario y estilos de coordenadas ajenas a WGS84 usan fallback compartido OpenFreeMap; no se finge que esos adaptadores estén disponibles en el mapa público.

Las peticiones de recursos cartográficos usan referrerPolicy=origin y credentials=omit. Así se envía solo http://localhost:3001/, nunca /mirror/:token; las API espejo y la página conservan no-referrer. No se intenta falsificar Referer/User-Agent con headers prohibidos del navegador. Atribución conservada.

Verificación: test de selección de proveedor compartido (OSM/LocationIQ/MapTiler/custom) y parámetros de privacidad; Chrome incógnito con proveedor real, 41 respuestas, cero 403, Referer limitado al origen, zoom/pan/selección operativos. Capturas mirror-tiles-fix.png y mirror-tiles-consola.png; esta última muestra un diagnóstico de respuestas reales por host/status, no una captura inventada de DevTools. Lint cero warnings y build/PWA verdes antes del commit. Replay público ya certificado en la entrega anterior; se volverá a ejecutar la regresión completa al cierre.

### Tarea 2 — Ayuda alineada y detalles finales

Miguel autorizó expresamente conservar las 34 preguntas y ajustar los ejemplos, ya que la especificación detallada pegada no contiene una lista exhaustiva. Se conservan siete categorías, IDs slug únicos, order/active y respuestas placeholder; se alinearon corte de motor, sinónimos y No puedo iniciar sesión. Listado final:

- **Uso del Mapa (5)**: Cómo ver la ubicación en tiempo real; Cómo seleccionar uno o varios vehículos; Cómo cambiar el tipo, color y tamaño del icono; Cómo crear y consultar una geocerca; Qué significan los estados del vehículo.
- **Envío de Comandos (5)**: ¿Cómo envío el comando de corte de motor?; Cómo volver a habilitar el motor; Por qué un comando aparece rechazado; Cómo consultar el historial de comandos; Qué hacer si un comando no llega.
- **Cuentas Espejo (5)**: Cómo generar un enlace de rastreo temporal; Cómo elegir vehículos o grupos para compartir; Cómo establecer la vigencia del enlace; Cómo revocar un enlace compartido; Qué hacer si el enlace no abre.
- **Eventos y Alertas (4)**: Cómo consultar las alertas del vehículo; Cómo configurar notificaciones; Qué significa una alerta de desconexión; Cómo filtrar eventos por fecha y vehículo.
- **Reportes (5)**: Cómo consultar y reproducir un recorrido; Cómo descargar un reporte Excel; Cómo consultar viajes y detenciones; Por qué no se muestra la altitud; Cómo interpretar velocidad y distancia.
- **Pagos y Facturación (4)**: Cómo consultar mi plan y fecha de vencimiento; Cómo registrar o verificar un pago; Qué ocurre si mi cuenta está suspendida; Cómo solicitar ayuda sobre una factura.
- **Problemas Comunes (6)**: No puedo iniciar sesión; Cómo cambiar mi contraseña; Cómo cerrar otras sesiones; Qué hacer si el mapa no carga; Qué hacer si la ubicación no se actualiza; Cómo contactar a soporte.

JSON fuente: src/help/content.json. prebuild sincroniza public/help/content.json; el widget consulta /help/content.json al montar, valida estructura/IDs y usa cache local o JSON incluido si falla. Para cambiar respuestas sin recompilar la aplicación, editar el archivo servido help/content.json del entorno correspondiente; actualizar también la fuente antes del siguiente build para no sobrescribir los cambios. Se aplican al volver a cargar el widget; no hay editor remoto ni publicación automática. Esqueleto durante carga, aviso offline con contenido guardado, panel ajustado a visualViewport y desplazamiento por teclado móvil. Soporte incluye la consulta cuando no hubo resultados.

Contadores mensuales de consultas fallidas/votos solo en este navegador (localStorage, máximo 200 claves), sin usuario, IP ni sesión y con redacción de emails/URLs/números/tokens habituales. No se transmiten al servidor. No es un dashboard agregado de todos los clientes ni anonimato garantizado para nombres que alguien escriba libremente; la revisión centralizada queda como mejora pendiente.

Verificado en Chrome: búsqueda/sinónimos, soporte con consulta, caché/aviso offline, acordeones por teclado, foco/Esc, persistencia y 375 px. Capturas de ayuda actualizadas. Pruebas de contenido/búsqueda pasan, lint cero warnings y build/PWA verdes. Teclado virtual de un celular real pendiente de comprobación del operador.

### Tarea 4 — Estado de WhatsApp administrativo

Tarjeta v2 después de Perfil en src/settings/v2/AccountPage.jsx (ubicación real del componente). Solo se monta con administrator===true. Verde conectado, rojo desconectado con aviso de alertas, amarillo/pulso conectando y gris desconocido/Evolution inaccesible. Refresh manual, última comprobación en segundos y polling de 15 s solo mientras la pestaña está visible; se reanuda al volver y se abortan peticiones/limpian timers al desmontar. No se añadió enlace a Evolution Manager porque es opcional y no hay URL local válida configurada.

GET `/api/admin/whatsapp/status`: sesión+epoch+admin, normaliza `{state,number,instanceName,lastCheck,evolutionReachable,message}`. Instancia vigilateh y número 2382192708 fijos; timeout upstream 5 s, no-store y error sanitizado unknown/false. POST `/api/admin/whatsapp/reconnect`: mismos permisos, 5 solicitudes/IP/usuario/minuto; consulta estado y retorna alreadyConnected o QR PNG validado/base64 con expiresIn=60. Ante error responde 502 `{error:no_se_pudo_generar_qr}` sin body/URL/key de Evolution. Tanto BFF como handlers rechazan al no administrador; no se amplían rutas públicas.

El adaptador intenta POST connect conforme al contrato solicitado; únicamente ante 404/405 usa GET connect, método definido en el [router oficial de Evolution](https://github.com/evolution-foundation/evolution-api/blob/main/src/api/routes/instance.router.ts). No hay retry de operaciones ante timeout ambiguo. Nunca se registra ni envía al navegador EVOLUTION_API_KEY.

Modal con instrucciones, QR 300 px, cuenta regresiva de 60 s y renovación a los 45 s; al volver de pestaña oculta renueva si corresponde. Al detectar open por polling cierra el modal y muestra toast. Error de generación permite reintentar. QR vencido no se sigue mostrando. No se guardan QRs en storage ni en logs.

Verificación backend: 19 tests aprobados, incluidos 401/403, guard BFF explícito, normalización de estados, Evolution inaccesible, QR, conexión existente, fallback de método y payload inválido. Chrome contra Traccar/BFF reales: usuario no admin sin tarjeta y endpoints 403; anónimo 401; administrador temporal recibe estado real local unknown/false. Estados conectado/desconectado y QR se verificaron con fixtures exclusivamente de UI, identificados con banner en las capturas. El QR de fixture codifica texto inocuo de QA, no una credencial WhatsApp. Polling detectó open en ≤15 s y cerró modal; reloj controlado verificó renovación a 45 s, pausa en hidden, reanudación y limpieza al salir. Datos/cuentas QA eliminados.

Capturas inspeccionadas: whatsapp-status-connected.png, whatsapp-status-disconnected.png, whatsapp-reconnect-modal.png, whatsapp-status-non-admin.png y extra whatsapp-status-local-guard.png. Lint cero warnings y build/PWA verdes antes del commit.

**Estado real y pendiente operativo:** se conserva EVOLUTION_URL local inaccesible (guard 127.0.0.1:1); EVOLUTION_API_KEY no está configurada y EVOLUTION_INSTANCE usa el default vigilateh. No se cambiaron esos guards para hablar con producción. Por tanto, no se certifica si el número real está conectado ni se ha escaneado un QR real. Para validar con Miguel se requiere Evolution local autorizado/configurado y estar frente al teléfono antes de generar el QR real; esa prueba queda pendiente. No se enviaron mensajes ni se creó/reinició una instancia real.

### Vulnerabilidades npm — estado 2026-10-10 (Tarea 3)

Diagnóstico de solo lectura con `npm audit --omit=dev --json` en raíz y deploy/crm-api (equivalente actual de --production), `npm ls`, revisión del código instalado/llamadas de la aplicación, advisories oficiales y consulta de versiones publicadas. Audit termina con exit 1 porque encuentra vulnerabilidades: no es un fallo de lint/build. No se ejecutó audit fix, no hubo overrides, upgrades/downgrades ni cambios a lockfiles por esta tarea.

Resultado producción: frontend **4 paquetes afectados: 1 alta, 2 moderadas, 1 baja**; sidecar **3 altas**. Estas cifras son paquetes, no fallos independientes: exceljs hereda uuid, y HPM/micromatch heredan braces. Hay siete advisories únicos entre ambos árboles. La cifra histórica de 10 del árbol frontend completo incluía dependencias de desarrollo y no se presenta como si hubiera sido corregida al excluirlas.

Rutas instaladas:

- exceljs 4.4.0 → archiver 5.3.2 → archiver-utils 2.1.0 → glob 7.2.3 → minimatch 3.1.5 → brace-expansion 1.1.18.
- exceljs 4.4.0 → archiver 5.3.2 → readdir-glob 1.1.3 → minimatch 5.1.9 → brace-expansion 2.1.4.
- jspdf 4.2.1 → dompurify 3.4.15.
- exceljs 4.4.0 → uuid 8.3.2.
- http-proxy-middleware 3.0.7 → micromatch 4.0.8 → braces 3.0.3.

| Advisory y severidad | Paquete/ruta | Parche compatible disponible | Alcance de input / producción actual | Decisión recomendada |
| --- | --- | --- | --- | --- |
| [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr), moderada: expansión cuadrática | Dos ramas brace-expansion anteriores | Sí: 1.1.21 / 2.1.7, publicadas y de la misma major | Instalado bajo dependencia prod. El exportador usa ExcelJS browser + writeBuffer, no patrones glob del cliente. Sin ruta conocida hacia expand(pattern) desde una celda o nombre de reporte; inferencia de la revisión, no garantía universal. | **FIX**: actualizar transitivas compatibles y validar exportación en una tarea de actualización. No aplicado en esta revisión. |
| [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7), alta: recursión de grupos | Mismas dos ramas brace-expansion | Sí; versiones anteriores cubren también este advisory | Mismo alcance; una futura API de archivos/globs sí requeriría revaluación. | **FIX**, mismo cambio compatible propuesto. |
| [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p), alta: parseCommaParts recursivo | Mismas dos ramas brace-expansion | Sí; versiones anteriores cubren también este advisory | Mismo alcance; no hay glob de usuario en el exportador actual. | **FIX**, mismo cambio propuesto; no contar como tres actualizaciones distintas. |
| [GHSA-p98j-92pf-mc4p](https://github.com/advisories/GHSA-p98j-92pf-mc4p), baja: hooks afterSanitize + IN_PLACE | jspdf → dompurify | Sí: 3.4.16, misma major, publicada | Dependencia prod. No hay llamadas IN_PLACE ni hooks afterSanitize en src; PDF usa text/autoTable, no doc.html. Input de reportes existe, pero no entra en el mecanismo vulnerable observado. | **FIX**: subir DOMPurify compatible y comprobar PDF. No aplicado. |
| [GHSA-6688-9rhm-gjv2](https://github.com/advisories/GHSA-6688-9rhm-gjv2), baja: rawtext root con IN_PLACE | Misma rama DOMPurify | Sí: 3.4.16 | Misma revisión; no se reutiliza un nodo IN_PLACE como HTML. | **FIX**, misma actualización propuesta. |
| [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq), moderada según npm | exceljs → uuid; exceljs aparece moderado por herencia | No dentro de uuid 8; parche ≥11.1.1 cambia major. Audit propone exceljs 3.4.0, un downgrade mayor que no se recomienda. | ExcelJS instalado llama exclusivamente uuidv4() sin argumentos en cf-rule-ext-xform; el advisory afecta v3/v5/v6 con buffer/offset externo. No se halló ese flujo en la aplicación. | **ACEPTAR** el riesgo residual para este uso concreto, con evidencia y revaluación si cambian UUID/exports. No ocultar el finding ni forzar downgrade. |
| [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm), alta | HPM → micromatch → braces; tres paquetes reportados por la misma causa | No hay parche publicado para braces afectado. Audit propone HPM 0.2.0, downgrade mayor incompatible; descartado. | Código de servidor prod. HPM usa filtro fijo por defecto `/`; su matcher hace comparación de prefijo y solo llama micromatch si el **patrón de configuración** es glob. URL/path del cliente no se convierte en patrón. No hay patrones de cliente en configuración actual. Inferencia de no exposición del mecanismo bajo ese contrato; la dependencia vulnerable permanece instalada. | **MONITOREAR** upstream y revisar antes de deploy. Mantener filtro fijo/función, no introducir glob no confiable. Si se abre esa entrada, **FIX** de arquitectura/filtro antes de habilitarla. |

Evidencia de alcance: src/common/util/exportExcel.js crea Workbook y usa xlsx.writeBuffer; package.json de ExcelJS apunta al build browser. exportPDF.js usa texto/autoTable. cf-rule-ext-xform instalado usa uuidv4 sin buffers. path-filter.js instalado distingue filtro de prefijo y patrón glob; configuración BFF no entrega globs. Estas conclusiones son sobre el código local revisado, no un pentest completo ni certificación de producción. Tests HTTP/WS, exportaciones y URL anidada de la corrida de hardening siguen como evidencia de regresión, no sustituyen los parches recomendados.

El análisis no elimina vulnerabilidades: quedan recomendados los FIX compatibles de brace-expansion y DOMPurify, la aceptación acotada de uuid y el seguimiento de braces/HPM. Una futura actualización deberá producir su propio diff/lockfile, repetir npm audit y validar XLSX/PDF/proxy antes de publicarse. Lint/build verdes certifican compilación y reglas de código, no ausencia de findings npm.

### Cierre de pendientes finales

| Tarea | Estado local | Commit |
| --- | --- | --- |
| 1 · Tiles | Completada: proveedor compartido, Referer solo origen y cero 403 en Chrome | 68036541 |
| 2 · Ayuda | Completada con 34 preguntas autorizadas; respuestas editoriales pendientes | 0c1f729e |
| 4 · WhatsApp | Implementada y probada; sesión real/escaneo pendientes por guard local | 6d2b026b |
| 3 · npm | Diagnóstico y decisiones documentados; sin modificar dependencias | Cuarto commit de esta entrega |

Regresión final: 15 tests frontend/utilidades + 19 backend aprobados; Chrome verificó reapertura de espejos sin sesión, Replay público, eventos, revocar/expirar, compartir y ayuda (incluye offline/teclado). Capturas de tiles ahora esperan recursos de viewport antes de capturar; se inspeccionaron con calles y marcador visibles. Se generaron las dos capturas de tiles y cuatro de WhatsApp requeridas, más el estado local con guard; capturas previas de ayuda/espejos actualizadas.

Pendientes delimitados: completar respuestas, revisión mensual centralizada de búsquedas/votos, teclado virtual de celular real, conexión/escaneo real en Evolution local autorizado y las actualizaciones de seguridad recomendadas. No se ha hecho push/deploy ni usado producción. El entorno permanece en http://localhost:3001; sidecar :8090 y Traccar local :18082. Los documentos untracked originales quedan fuera de los cuatro commits.

Comprobación de cierre: frontend, /api/server, /api/crm/health y /help/content.json → 200; /api/devices y /api/admin/whatsapp/status anónimos → 401. SQL de limpieza: cero usuarios QA y cero dispositivos QA. E: 5,275,758,592 bytes, siempre por encima de 5 GB; sin podas ni cambios a openintel-*. Escaneo del diff desde a033f0f2: sin claves privadas, JWT ni credenciales literales detectadas; tres IPv4 revisadas, todas loopback de fixtures/guard local. Cuarto commit limitado al reporte de diagnóstico; ambos lockfiles intactos en la revisión npm. Lint cero warnings y build/PWA verdes antes de cada uno de los cuatro commits.

## Post-deploy crítico — Issue 1, diagnóstico antes de modificar código — 2026-10-11

Estado: diagnóstico en curso; parada obligatoria antes de continuar con issues 2–5. HEAD cca28e92, rama refactor-v2-integral. No correcciones, commits, builds ni deploys en esta etapa.

- Se abrió Comandos en el navegador integrado. Miguel inició sesión con su cuenta habitual; credenciales no solicitadas ni copiadas al chat. MOTO DT150 (deviceId 263) aparece en línea; se seleccionó y abrió Restablecer Motor sin pulsar Enviar desde el agente. Modal reproducido: título genérico «Confirmar comando», aviso genérico y JSON `{ "type": "engineResume", "attributes": {} }`. El defecto de presentación queda confirmado.
- Código actual: CommandSender.jsx:285 llama a `onSend(pending)` para ambos botones; CommandsPage.jsx:69 recorre los dispositivos seleccionados y llama a `sendCommand({ ...payload, deviceId })`; useCommandTracking.js:27 realiza POST `/api/commands/send`. El toast solicitado ya existe en CommandsPage.jsx. La hipótesis «botón desconectado» no queda sustentada por esta lectura.
- Diagnóstico remoto solo lectura, observado a 2026-10-11T07:05:58Z: Nginx registra POST `/api/commands/send` HTTP 200 a 06:25:59, 06:29:33, 06:29:46 y 06:30:07 UTC. tc_command_history contiene engineResume para deviceId 263 con timestamps coincidentes (IDs 2,3,4,6); el ID2 figura success y los otros sent. Son envíos previos del operador, no comandos nuevos enviados por el agente. No se imprimieron IPs, cookies, tokens ni datos de otros vehículos.
- Limitación: el navegador integrado disponible no expone DevTools Network ni captura de requests; se pidió a Miguel una prueba única en Chrome, reportando presencia del POST, payload, status, respuesta y resultado físico. Los logs anteriores prueban que hubo POSTs aceptados, pero no sustituyen la captura exacta de la nueva reproducción ni certifican que la moto arranque.
- Hallazgo a revisar después de la parada: useCommandTracking reconoce cualquier commandResult posterior del vehículo como confirmación, sin correlacionar contenido/comando; también relaciona engineResume con ignition=true, aunque habilitar alimentación no demuestra que el motor se haya encendido. Además reintenta cada 15 segundos hasta cinco veces. No se modificó ese comportamiento ni se declara causa raíz sin la evidencia de la reproducción.
- Evidencia redactada: E:\VigilaTeh-backups\deploy-20261010-1521\issue1-command-readonly-diagnostic.json. Pendiente resultado de DevTools; no se afirma «arreglado». No se tocaron workflows, configuración, permisos, datos del GPS ni producción salvo las lecturas y la interacción de selección/modal.

### Issue 1 — evidencia de Miguel y correlación del envío (01:08:47 México)

- Captura recibida: muestra el panel Comando de la tarjeta del mapa, no la pantalla nueva /commands. Mensaje commandResult de MOTO DT150: «Already in the state of fuel supply to resume, the command is not running!», fechado 2026-10-11 01:08:47. Interpretación acotada: el GPS informa que considera la alimentación ya restablecida y no repite la operación. No demuestra que físicamente permita arrancar ni que el relé/cableado estén en el estado esperado.
- En la porción visible de Network figura `send?deviceId=263` con 304: corresponde a la consulta GET de comandos guardados utilizada por BaseCommandView.jsx:38, no al POST de envío. La captura no muestra el payload ni la respuesta HTTP del POST.
- Correlación remota posterior, solo lectura: Nginx registra POST /api/commands/send HTTP 200 a 07:08:47 UTC (01:08:47 México). tc_command_history ID11 registra engineResume, deviceId263, status sent, a 07:08:47.166711Z. También hay POSTs 200 y registros coincidentes a 01:07:07, 01:07:37, 01:07:58 y 01:08:38 México. Esto sí acredita que el envío HTTP salió de la plataforma en esta reproducción. El agente no envió comandos adicionales.
- Defecto confirmado de interpretación de resultados en el flujo de mapa: StatusCard.jsx:559–573 considera ejecutado cualquier evento commandResult posterior del mismo dispositivo, sin leer el contenido; completeCommand, líneas 495–504, muestra «Comando ejecutado» en verde. Así, un resultado que explícitamente dice que la operación no se ejecutó puede presentarse como ejecutado. El estado sent del historial sigue siendo distinto de esa confirmación local de la tarjeta.
- El flujo /commands tiene una comprobación equivalente en useCommandTracking.js:67–77 y el defecto visual de JSON en CommandSender.jsx. Son dos flujos que habrá que contemplar en la corrección; no basta con cambiar solo el modal de CommandSender.
- Evidencia actualizada: E:\VigilaTeh-backups\deploy-20261010-1521\issue1-command-after-screenshot.json. Resultado físico pendiente de Miguel. Parada de diagnóstico respetada, sin corrección de código, commit o deploy; no se declara restablecimiento físico logrado.

### Issue 1 — confirmación física del operador

Miguel confirmó: «listo bro ya enciende». Para esta reproducción quedan acreditados el POST HTTP 200, el registro engineResume en historial, la respuesta del GPS y el arranque físico reportado por el operador. No se reproduce un bloqueo actual de envío ni se atribuye el restablecimiento a una corrección de código: no se aplicó ninguna. Permanecen pendientes el modal amigable y la interpretación del commandResult para evitar mensajes de ejecución engañosos. Diagnóstico entregado y parada solicitada respetada; issues 2–5 y deploy de fixes aún no ejecutados.

### Post-deploy fixes completos — Issue 1 implementado en local

Modal reutilizable para Restablecer Motor (azul, sin JSON ni CONFIRMAR), apagado (rojo, CONFIRMAR obligatorio), Ping/Reinicio y confirmación en el panel del mapa. El POST existente permanece; un envío aceptado solo muestra «Comando enviado. Pendiente de confirmación del GPS.». Ambos flujos exigen commandResult posterior del mismo dispositivo con texto positivo para marcar ejecución; ignición ya no equivale a ACK y respuestas negativas/no-op no se muestran como ejecutadas. Timeout 90 segundos sin reenvíos automáticos de comandos físicos. Historial diferencia enviado, ejecutado y fallido. Parser conservador: respuestas no reconocidas permanecen pendientes, no se inventa confirmación.

Validación: unit test ACK positivo/negativo, otro dispositivo, evento antiguo, ignición y respuesta desconocida; lint global sin warnings, lint de archivos finales y build/PWA verdes. Chrome local/CDP observó POST real del frontend con deviceId263/type engineResume/attributes vacío, respuesta aislada 200, toast pendiente y modal de apagado bloqueado hasta CONFIRMAR. Cero comandos nuevos enviados a GPS reales en QA. Captura issue1-modal-local.png. La evidencia del POST productivo y arranque físico de Miguel permanece documentada arriba. Producción aún no contiene estos cambios.

### Post-deploy fixes — Issue 2 completado

Eventos Traccar ordenados por eventTime descendente antes de paginar; desempate por id descendente sin mutar el array original. Historial backend ya usaba created_at DESC y ahora añade id DESC para paginación determinista. La vista de comandos vuelve a primera página al refrescar por envío/ACK. Test de 26 eventos valida límite entre páginas y desempates; lint global y build/PWA verdes. Sin cambios en producción.

### Post-deploy fixes — Issue 3 completado en local

Espejo con raíz 100dvh, mapa flexible y ResizeObserver; panel inferior móvil por debajo de 768 px y columna lateral en escritorio. Se corrigió además el acceso a server.attributes cuando server es null durante la carga. Countdown actualizado cada segundo y overflow contenido.

Validación: lint global y build/PWA verdes; test de estilo con server null. Chrome aislado con fixture público: 375×812 y 1440×960 muestran mapa, vehículo y countdown, sin overflow horizontal ni errores de página. Capturas issue3-espejo-375.png e issue3-espejo-1440.png. No se crearon enlaces ni vehículos de producción; validación en Android real pendiente de Miguel.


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
