# Roles y permisos efectivos de VigilaTeh

Revisión del código: 2026-10-14. Multi-tenant habilitado. Este documento distingue navegación, autorización del sidecar y permisos nativos de Traccar: un menú oculto no constituye una prohibición del backend.

## Resolución del rol

Frontend: src/common/auth/roles.js y useCurrentRole.js. is_super_admin=true **o** administrator=true se representa como SUPER_ADMIN. tenant_role reconocido tiene precedencia para ADMIN/MANAGER/VIEWER; role=MANAGER es el fallback legado y el resto cae a VIEWER, no ADMIN.

Backend: deploy/crm-api/tenant.js consulta DB en cada resolución. Solo attributes.is_super_admin===true concede alcance global; ADMIN/MANAGER/VIEWER provienen de tc_tenant_members. Sin membresía o con empresa suspendida se deniega acceso (salvo Súper Admin). Tenant/rol enviados por el cliente no conceden privilegios. El cambio de contraseña obligatorio restringe acceso hasta completarlo.

## Matriz

| Funcionalidad | Súper Admin | Admin | Manager | Viewer |
| --- | --- | --- | --- | --- |
| Mapa y última posición | Todos los GPS y empresas, snapshot global WebSocket cada 2 s | Dispositivos accesibles por permisos/grupo raíz de su empresa | Solo asignados o accesibles por grupos/permisos nativos | Solo asignados/permisos nativos |
| Empresas | Crear, editar, cuotas, suspender/reactivar/cancelar; global | Leer/editar nombre y contacto de la propia | No; puede consultar cuota de su empresa | No |
| Usuarios | Globales y sin membresía; crear/editar/trasladar/reset/baja lógica protegida | Crear/editar/deshabilitar clientes de su empresa; asignación y permisos | No gestión de usuarios por sidecar | No |
| Eliminar usuarios | Soft delete con ELIMINAR; no actor propio, Súper Admin, owner ni cuenta interna | No endpoint global de baja; deshabilitación y funciones de cuenta según protección | No | No |
| Crear dispositivos | Cualquier empresa activa dentro de cuota | Su empresa dentro de cuota | Endpoint /api/admin/devices: su empresa, solo él o usuarios que gestiona, dentro de cuota | No |
| Editar apariencia/dispositivo | Global; conserva tenant al PUT nativo | Propia empresa, según flags nativas | La UI ofrece creación; PUT nativo de dispositivo requiere ADMIN y se deniega | No |
| Eliminar dispositivo | Endpoint administrativo; elimina GPS con confirmación y auditoría | Su empresa por endpoint administrativo | No | No |
| Mover dispositivo/usuario entre empresas | Sí, con cuota, permisos y auditoría | No | No | No |
| Geocercas nativas: leer | Alcance nativo administrativo | Las accesibles por permisos nativos | API según permisos; la navegación principal lo restringe | API según permisos; la navegación principal lo restringe |
| Geocercas nativas: crear/editar/borrar | Sí si administrador nativo; guard de edición según cuenta | Depende de readonly=false y can_geofence, más permisos nativos | No prohibición categórica por rol en accounts.js: depende de readonly/can_geofence y Traccar | Igual: el rol por sí solo no deniega estas mutaciones si las flags/política lo permiten |
| Configuración de avisos por geocerca | Configurar entrada/salida por dispositivo de la empresa resuelta; respeta readonly/can_geofence | Geocercas accesibles y dispositivos propios; mismos guards de edición | Denegado por requireTenantAdmin | Denegado por requireTenantAdmin |
| Georutas | CRUD global, asignación solo dentro de la empresa de la ruta, recálculo, estados e historial | CRUD/asignación/recálculo e historial de su empresa; RLS forzado | Sin UI ni API administrativa | Sin UI ni API administrativa |
| Cobro a clientes, recordatorios, facturas/pagos | Administrador global; cobro de empresa y clientes | Sus clientes/empresa | No por sidecar | No |
| Cobros/licencias entre empresas | Sí, /api/super/company-billing | No | No | No |
| WhatsApp por empresa | Conectar/desconectar/QR de empresa en su contexto | Instancia de su empresa; credenciales permanecen en servidor | No | No |
| WhatsApp principal legacy /api/admin/whatsapp | Exige administrator nativo=true además de sesión | No si administrator=false | No | No |
| Auditoría v2 | Global, sin máscara | Empresa propia; email/teléfono enmascarados | No, salvo permiso especial audit_support | No, salvo permiso especial audit_support |
| Soporte audit_support | Puede provisionarlo como atributo protegido | No puede autoelevarlo | Solo lectura de auditoría de su empresa, sin finanzas, si se provisionó | Igual |
| Comandos | Dispositivos accesibles nativamente, readonly=false y limitCommands=false; avanzados | Igual, avanzados por scopeAdmin | La UI no abre la sección; API permite rápidos si flags/políticas lo permiten. Avanzados solo si role legado=MANAGER | UI sin sección; API puede permitir rápidos si flags/políticas lo permiten, nunca avanzados por rol Viewer |
| Permisos finos de comandos | Admin no aplica la restricción fina de Viewer | Admin no aplica la restricción fina de Viewer | can_command global + por dispositivo cuando hay política configurada | Igual; además flags nativas |
| Reportes/exportaciones | Rutas y datos nativos; exportación auditada | UI habilitada, permisos/flags nativas | UI restringida; acceso directo depende de permisos nativos/disableReports/allowExport | Igual |
| Cuenta propia, teléfono y contraseña | Sí | Sí | Sí | Sí |
| Cuentas espejo | API según dispositivos accesibles, validaciones y política existente | Igual, de su empresa | UI limitada; no asumir denegación por ocultación | Igual |
| Cuotas de usuarios/dispositivos | Configura por empresa; creaciones/traslados respetan cuota | No puede aumentarlas; creaciones respetan límites | No puede aumentarlas; creación de dispositivo consume cuota de empresa | No puede aumentarlas ni crear |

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
- geofence-notify.js: requireTenantAdmin, permisos nativos sobre geocerca, vínculo de dispositivos a empresa, compensación ante fallo.
- georoutes.js y migración 017: requireTenantAdmin, validación de asignaciones y cinco tablas con RLS forzado.
- Migraciones 011–017: RLS forzado en tablas de aplicación. tc_devices/tc_users y otras tablas nativas conservan autorización de Traccar; no se afirma que todas tengan RLS.

## Inconsistencias detectadas

1. administrator=true implica SUPER_ADMIN visual, pero el backend global requiere is_super_admin booleano. Una cuenta interna nativa no debe considerarse Súper Admin solo por su UI.
2. Manager/Viewer se limitan principalmente a mapa/cuenta/ayuda en App.jsx. Eso no garantiza que toda API nativa de reportes/geocercas/comandos esté prohibida por rol. Las flags y políticas deben reflejar la intención del operador.
3. Comandos avanzados consulta attributes.role=MANAGER legado, mientras el rol actual se resuelve de tenant_role/membresía. Un Manager solo con tenant_role no obtiene automáticamente ese permiso avanzado.
4. Un Viewer puede tener readonly=false y limitCommands=false. La existencia/ausencia de una política can_command cambia el resultado; no prometer que todo Viewer es solo lectura en API.
5. Admin tiene userLimit nativo 50 al crearse aunque su cuota lógica de empresa puede ser otra. La cuota lógica no elimina el límite adicional de Traccar.
6. /api/account/revoke-other-sessions legado declara 501; la revocación efectiva está en /api/billing/auth/revoke-others del BFF. El frontend debe usar el endpoint vigente.
7. Fecha de alta de GPS legado no está en una columna nativa: el badge muestra “No registrada” si no existe timestamp confiable en atributos o evento auditado device.create; no se usa lastUpdate como alta.

Se documentan estas diferencias; este bloque no cambia roles ni eleva permisos para ocultarlas.

El alcance global del mapa no sustituye los permisos nativos para comandos e historial. El badge considera clientes Manager/Viewer asignados, sin inventar fecha de alta.
