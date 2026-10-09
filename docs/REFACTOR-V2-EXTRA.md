# VigilaTeh — refactor extraordinario

Fecha: 09/10/2026. Rama refactor-v2-integral. Base e26dc0c2.

Cuatro tareas, cuatro commits separados; sin push ni deploy. Los 13 untracked previos permanecen protegidos.

| Tarea | Estado | Evidencia |
|---|---|---|
| 2 Diseño | en validación | Tokens, tema claro y 14 componentes v2 con PropTypes; aplicación inicial a Cobro, Notificaciones, Replay y reportes |
| 4 Comandos | pendiente | Verificación de tipos contra código oficial 6.15.3 |
| 1 Ajustes | pendiente | Cuenta y Usuarios; comprobar alcance real de revocación |
| 3 Video | pendiente | Stubs admin-only, sin transmisión real |

## Decisiones

- Traccar 6.15.3 define positionSingle para consulta puntual; no sustituir por positionPeriodic, que cambia el intervalo de reporte. Validar soporte por dispositivo.
- Un HTTP aceptado no confirma ejecución física: historial sent hasta ACK. Sin pruebas que envíen comandos reales.
- Código oficial consultado: https://raw.githubusercontent.com/traccar/traccar/v6.15.3/src/main/java/org/traccar/model/Command.java y SessionResource.java en el mismo directorio api/resource.
- SessionResource revoca token individual y termina sesión actual; no ofrece cierre global de sesiones web. Un guard sidecar solo protege rutas que atraviesen ese guard; no anunciar revocación global hasta cubrir REST/socket/directo.
- Retener lógica de tracking/replay/reportes y no enviar avisos reales. DRY_RUN permanece activo.

## Pendientes de validación

Lint/build por commit, smoke UI con datos sintéticos, capturas requeridas y pruebas de autorización de endpoints nuevos. Despliegue, cámaras y GPS físico quedan a cargo de Miguel después de revisión local.
