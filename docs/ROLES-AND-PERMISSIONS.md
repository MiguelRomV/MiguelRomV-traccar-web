# Roles y permisos efectivos de VigilaTeh

Revisión del código: 2026-10-15. Multi-tenant habilitado. Este documento distingue navegación, autorización del sidecar y permisos nativos de Traccar: un menú oculto no constituye una prohibición del backend.

## Resolución del rol

Frontend: is_super_admin booleano tiene prioridad; después tenant_role ADMIN/MANAGER/VIEWER reconocido. Solo sin rol de empresa se conserva administrator=true como compatibilidad visual legacy. La autoridad global del backend siempre depende de is_super_admin almacenado en DB.

Backend: deploy/crm-api/tenant.js consulta DB en cada resolución. Solo attributes.is_super_admin===true concede alcance global; ADMIN/MANAGER/VIEWER provienen de tc_tenant_members. Sin membresía o con empresa suspendida se deniega acceso (salvo Súper Admin). Tenant/rol enviados por el cliente no conceden privilegios. El cambio de contraseña obligatorio restringe acceso hasta completarlo.

## Matriz

| Funcionalidad | Súper Admin | Admin | Manager | Viewer |
| --- | --- | --- | --- | --- |
| Mapa y última posición | Todos los GPS y empresas, snapshot global WebSocket cada 2 s | Dispositivos accesibles por permisos/grupo raíz de su empresa | Solo asignados o accesibles por grupos/permisos nativos | Solo asignados/permisos nativos |
| Empresas | Crear, editar, cuotas, suspender/reactivar/cancelar; global | Leer/editar nombre y contacto de la propia | No; puede consultar cuota de su empresa | No |
| Usuarios | Globales y sin membresía; crear/editar/trasladar/reset/baja lógica protegida | Crear/editar/deshabilitar clientes de su empresa; asignación y permisos | No gestión de usuarios por sidecar | No |
| Eliminar usuarios | Soft delete con ELIMINAR; no actor propio, Súper Admin, owner ni cuenta interna | No endpoint global de baja; deshabilitación y funciones de cuenta según protección | No | No |
| Crear dispositivos | Empresa activa dentro de cuota | Su empresa dentro de cuota | No, UI y API bloqueadas | No |
| Editar apariencia/dispositivo | Modal completo global, IMEI inmutable | Modal completo en su empresa según flags | Solo nombre, tipo, tamaño, color y notas de sus GPS asignados, por PATCH /api/manager/devices/:id; campos extra 400 | No |
| Eliminar dispositivo | Endpoint administrativo; elimina GPS con confirmación y auditoría | Su empresa por endpoint administrativo | No | No |
| Mover dispositivo/usuario entre empresas | Sí, con cuota, permisos y auditoría | No | No | No |
| Geocercas nativas: leer | Alcance administrativo | Permisos nativos | Solo vinculadas a sus dispositivos asignados en su empresa | Permisos nativos existentes |
| Geocercas nativas: crear/editar/borrar | Según flags de cuenta | Según flags/permisos nativos | Sí, todos los GPS vinculados deben estar asignados al Manager; se rechaza modificar una geocerca compartida fuera de su alcance | Política nativa existente |
| Configuración de avisos por geocerca | Sí | Sí, propia empresa | Sí, alcance asignado y protección de geocerca compartida; respeta readonly/can_geofence | No |
| Georutas | CRUD global y asignación dentro de la empresa de la ruta | CRUD de su empresa | Solo las creadas por él; dispositivos, estados y eventos filtrados por asignación vigente; no puede editar asignaciones revocadas | No |
| Cobro a clientes, recordatorios, facturas/pagos | Administrador global; cobro de empresa y clientes | Sus clientes/empresa | No por sidecar | No |
| Cobros/licencias entre empresas | Sí, /api/super/company-billing | No | No | No |
| WhatsApp por empresa | Conectar/desconectar/QR de empresa en su contexto | Instancia de su empresa; credenciales permanecen en servidor | No | No |
| WhatsApp principal legacy /api/admin/whatsapp | Exige administrator nativo=true además de sesión | No si administrator=false | No | No |
| Auditoría v2 | Global, sin máscara | Empresa propia; email/teléfono enmascarados | No, salvo permiso especial audit_support | No, salvo permiso especial audit_support |
| Soporte audit_support | Puede provisionarlo como atributo protegido | No puede autoelevarlo | Solo lectura de auditoría de su empresa, sin finanzas, si se provisionó | Igual |
| Comandos | Acceso universal mediante credencial de servicio después de verificar rol en DB; flags y política vigentes | Dispositivos accesibles de su empresa | engineStop, engineResume, positionSingle sobre asignados; bloquea SMS y avanzados, incluido reinicio | Política fina y flags existentes, sin avanzados |
| Permisos finos de comandos | Admin no aplica la restricción fina de Viewer | Admin no aplica la restricción fina de Viewer | can_command global + por dispositivo cuando hay política configurada | Igual; además flags nativas |
| Reportes/exportaciones | Sí, exportación auditada | Sí, exportación auditada | Sí, dispositivos/grupos asignados; exportación auditada antes de descargar; respeta disableReports/allowExport | Política nativa existente |
| Cuenta propia, teléfono y contraseña | Sí | Sí | Sí | Sí |
| Cuentas espejo | Sí | Sí, propia empresa | Sí, solo asignados directamente o por grupo; acceso público revalida permisos | Política existente |
| Cuotas de usuarios/dispositivos | Configura | Lee, creaciones respetan límite | Solo consultar; no crear dispositivos ni usuarios | No |

Las cuotas se serializan con bloqueo sobre la fila tenant. Usuarios cuentan membresías no eliminadas; dispositivos cuentan attributes.tenant_id. Las cuentas deshabilitadas aún consumen cuota mientras no tengan baja lógica. Los owners, flags nativas y permisos de grupo son adicionales al rol lógico.

## Fuentes de autoridad

- tenant.js: resolve, requireSuperAdmin, requireTenantAdmin, quota, member/device; ámbito transaccional app.tenant_id/app.is_super_admin.
- tenant-native.js: impide elevar privilegios, compartir entidades de otra empresa, usar DELETE nativo de usuarios o saltarse la gestión de dispositivos. No es un guard general de todos los endpoints nativos.
- accounts.js: roleFields, can_geofence, flags, edición de usuarios y política por dispositivo.
- device-management.js, super-management.js, master-admin.js, tenant-routes.js: gestión, cuotas, traslados, bajas y cobro global.
- api.js: authenticate/scopeAdmin/admin y guard de comandos; bff.js: sesión, Origin, revocación y WebSocket.
- audit-routes.js: RLS, lectura enmascarada, Soporte sin finanzas y exportación.
- tenant-whatsapp.js: solo administradores del tenant, secretos de instancia en servidor.
- Navigation.jsx, App.jsx y SettingsMenu.jsx: navegación visible y rutas; no sustituyen los guards backend.
- geofence-notify.js: requireManagerOrAdmin, permisos nativos sobre geocerca, vínculo de dispositivos a empresa, compensación ante fallo.
- georoutes.js y migración 017: requireManagerOrAdmin, validación de asignaciones y cinco tablas con RLS forzado.
- Migraciones 011–017: RLS forzado en tablas de aplicación. tc_devices/tc_users y otras tablas nativas conservan autorización de Traccar; no se afirma que todas tengan RLS.

## Límites conservados

- Viewer conserva sus políticas nativas; este cambio no redefine su rol.
- readonly, can_geofence, limitCommands, disableReports y allowExport siguen siendo restricciones adicionales.
- El legado administrator sin tenant_role puede verse como Súper Admin en frontend; no concede alcance global en backend.
- Los límites nativos de Traccar pueden ser más estrictos que la cuota lógica de empresa.
- El alta de GPS legacy sin timestamp confiable muestra “No registrada”.
- WhatsApp personal mantiene su vigencia de cuatro horas y las preferencias existentes; no se reactiva automáticamente.

## Cambios de autorización del 15 de octubre

manager-scope.js aplica las restricciones de rol a las API, incluidos los endpoints nativos. tenant.js vuelve a comprobar asignación directa o por grupo y empresa. manager-geofences.js protege geocercas compartidas; georoutes.js limita por created_by y permisos actuales. Los canales WhatsApp/push resuelven permisos directos o por grupos vigentes, siempre dentro de la empresa. Las 17 tablas de aplicación conservan RLS forzado; no se agrega una migración de esquema en esta entrega.

## Edición limitada del Manager — 15 de octubre

El Manager usa el modal específico desde el mapa; conserva GPS/Eventos/Geocercas/Repetición de ruta. IMEI, modelo, chip/teléfono, grupo, cliente, borrado y movimientos permanecen bloqueados. La whitelist de cinco campos se valida en backend, con auditoría y compensación. PUT/POST/DELETE nativos de devices siguen denegados.
