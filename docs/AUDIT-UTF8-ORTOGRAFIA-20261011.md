# Auditoría UTF-8 y ortografía — 2026-10-11

## Alcance y hallazgos

Se analizaron 421 archivos de código, traducciones, JSON, estilos y SVG de src. Todos decodifican como UTF-8; ninguno tenía BOM.

Coincidencias iniciales del barrido amplio Ã/Â:
- `src/billing/KillSwitchDialog.jsx`: 6 coincidencias.
- `src/resources/l10n/pt_BR.json`: 3 coincidencias.

Se corrigieron seis secuencias en KillSwitchDialog.jsx:62–63 y la etiqueta accesible de MirrorVehiclesPanel.jsx:6. Las tres Ã de pt_BR.json son letras correctas del portugués y se conservan. No era un fallo de Vite ni un archivo Latin-1: los literales ya estaban corruptos dentro de archivos UTF-8.

La revisión de typos no encontró recivido, haiga, clickear ni configuracion en textos visibles. Los nueve candidatos sin acentos del inventario son identificadores estables de preguntas: no se cambian. «No se pudo» es el prefijo habitual de errores. «Suspender» corresponde al acceso de una cuenta por facturación; «deshabilitada» describe el estado de una cuenta cuya configuración está incompleta: se conserva la distinción.

El meta charset ya era la primera etiqueta de head. Nginx no declaraba charset; su validación y cambio se registran en el informe de deploy.

## Guard anti-regresión

npm run lint ejecuta scripts/check-source-encoding.cjs antes de ESLint. Revisa UTF-8 estricto, BOM, controles C1, caracteres de reemplazo, secuencias reversibles Windows-1252/Latin-1 y palabras españolas dañadas conocidas. Conserva letras válidas en otros idiomas. Tres pruebas comprueban texto correcto, corrupción y bytes inválidos. No garantiza detectar cualquier error ortográfico futuro.

## Inventario de textos con acentos o símbolos

Se revisaron las líneas siguientes de los componentes solicitados; se incluyen comentarios y símbolos para no omitir candidatos. Números y posibles secretos están omitidos. Los archivos sin líneas no ASCII también se enumeran.

### src/billing/api.js

- L11: `"No se pudo completar la operación (" + response.status + ")",`

### src/billing/AuditTable.jsx

- L38: `return <Alert severity="error">No se pudo cargar la auditoría.</Alert>;`
- L55: `<TableCell>{i.ip || "—"}</TableCell>`

### src/billing/BillingPage.jsx

- L98: `subtitle="Control de ingresos y vigencias de tu operación"`
- L121: `label="Buscar cliente…"`

### src/billing/ClientModal.jsx

- L14: `const tabs = ["Info", "Pago", "Extender", "Notificar", "Auditoría"];`
- L86: `? "Prueba simulada: no se envió ningún mensaje real."`
- L88: `? "Notificación enviada a WhatsApp."`
- L89: `: "Notificación enviada por email."`
- L128: `{tab === 3 ? "Enviar notificación" : "Guardar"}`
- L143: `{client.email} · {client.vehicleCount} vehículos`
- L146: `Último acceso:{" "}`
- L149: `: "—"}{" "}`
- L150: `· {client.lastDevice || "—"}`
- L160: `{p.name} · {p.price} {p.currency}`
- L202: `label="Método"`
- L223: `label="Días (1–365)"`
- L234: `? "Este cliente no tiene teléfono configurado. Edítalo primero."`
- L245: `? "Verificando servicio de envío…"`
- L247: `? "Pruebas locales: no se enviará ningún mensaje real."`
- L250: `? "Se enviará vía WhatsApp al número del cliente."`
- L251: `: "Se enviará por email al cliente."`
- L254: `? "Evolution no disponible. Verifica en Ajustes → Cuenta."`
- L255: `: "La conexión con WhatsApp no está configurada. Verifica en Ajustes → Cuenta."`
- L256: `: "El envío por email no está configurado."}`

### src/billing/ClientRow.jsx

- L16: `: "—"}`

### src/billing/ClientsTable.jsx

- L32: `: "—",`
- L49: `label={c.suspended ? "Suspendido" : c.status || "Sin suscripción"}`
- L53: `{ key: "vehicleCount", label: "Vehículos" },`
- L56: `label: "Suspensión",`
- L99: `emptySubtitle="Prueba otro estado o una búsqueda diferente."`

### src/billing/KillSwitchDialog.jsx

- L26: `? '¿Suspender cuenta de ${client.name}?'`
- L27: `: '¿Reactivar cuenta de ${client.name}?'`
- L62: `? "El usuario no podrá iniciar sesión. Los GPS seguirán enviando datos y el historial quedará intacto."`
- L63: `: "La cuenta recuperará el acceso si no tiene otra restricción. Los datos e historial se conservan."}`

### src/billing/KpiCards.jsx

- L9: `? "—"`
- L15: `["Clientes activos", data?.active_clients ?? "—"],`
- L16: `["Facturas vencidas", data?.overdue_invoices ?? "—"],`
- L17: `["Por vencer 7 días", data?.upcoming_due ?? "—"],`
- L43: `— vs mes anterior`

### src/commands/commandResult.js

- L3: `"Comando enviado. Pendiente de confirmación del GPS.";`

### src/commands/components/CommandHistory.jsx

- L39: `emptyTitle="Todavía no hay comandos"`
- L40: `emptySubtitle="Los envíos y sus confirmaciones aparecerán aquí."`
- L47: `{ key: "device_id", label: "Vehículo" },`
- L56: `{ key: "method", label: "Método" },`

### src/commands/components/CommandSender.jsx

- L53: `title="Selecciona un vehículo"`
- L54: `subtitle="Elige un vehículo de la lista para consultar acciones e historial."`
- L60: `El apagado de motor es una acción crítica. Úselo con precaución.`
- L64: `<Tab label="Comandos Rápidos" />`
- L83: `? "El vehículo está fuera de línea"`
- L143: `title={textEnabled ? "Enviar SMS" : "SMS no está configurado"}`
- L207: `<TextField disabled label="Velocidad máxima (km/h)" />`

### src/commands/components/DeviceList.jsx

- L32: `<Typography>{device?.name || "Selecciona un vehículo"}</Typography>`
- L33: `<Typography>Modelo GPS: {device?.model || "—"}</Typography>`
- L35: `Último reporte:{" "}`
- L43: `: "—"}`

### src/commands/components/ModalCommandConfirmation.jsx

- L52: `Vehículo {devices.map((d) => d.name).join(", ")}.{" "}`
- L56: `? "Se restaurará la alimentación del motor."`
- L57: `: "Confirma el envío al vehículo seleccionado."}`
- L69: `<Typography>Se solicitará la ubicación actual del GPS.</Typography>`
- L73: `El GPS se reiniciará y puede desconectarse temporalmente.`

### src/commands/useCommandTracking.js

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Badge.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Button.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Card.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/DataTable.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/EmptyState.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/FilterBar.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Input.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Modal.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/PageHeader.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/ResponsiveModal.jsx

- L60: `aria-label="Cerrar diálogo"`

### src/common/components/v2/SectionLayout.jsx

- L50: `aria-label={'Abrir menú de ${title}'}`

### src/common/components/v2/SectionMenu.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/SectionTitle.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Select.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/SkeletonLoader.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Tabs.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/Toast.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/common/components/v2/WizardStepper.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/help/content.json

- L10: `"question": "Cómo ver la ubicación en tiempo real",`
- L11: `"answer": "[Contenido pendiente — Miguel editará]",`
- L12: `"keywords": ["live", "ubicación", "gps"],`
- L18: `"question": "Cómo seleccionar uno o varios vehículos",`
- L19: `"answer": "[Contenido pendiente — Miguel editará]",`
- L20: `"keywords": ["selección", "lista", "unidades"],`
- L26: `"question": "Cómo cambiar el tipo, color y tamaño del icono",`
- L27: `"answer": "[Contenido pendiente — Miguel editará]",`
- L34: `"question": "Cómo crear y consultar una geocerca",`
- L35: `"answer": "[Contenido pendiente — Miguel editará]",`
- L36: `"keywords": ["zona", "geocerca", "perímetro"],`
- L42: `"question": "Qué significan los estados del vehículo",`
- L43: `"answer": "[Contenido pendiente — Miguel editará]",`
- L44: `"keywords": ["online", "sin señal", "detenido"],`
- L52: `"name": "Envío de Comandos",`
- L57: `"question": "¿Cómo envío el comando de corte de motor?",`
- L58: `"answer": "[Contenido pendiente — Miguel editará]",`
- L73: `"question": "Cómo volver a habilitar el motor",`
- L74: `"answer": "[Contenido pendiente — Miguel editará]",`
- L81: `"question": "Por qué un comando aparece rechazado",`
- L82: `"answer": "[Contenido pendiente — Miguel editará]",`
- L89: `"question": "Cómo consultar el historial de comandos",`
- L90: `"answer": "[Contenido pendiente — Miguel editará]",`
- L97: `"question": "Qué hacer si un comando no llega",`
- L98: `"answer": "[Contenido pendiente — Miguel editará]",`
- L99: `"keywords": ["offline", "gprs", "conexión"],`
- L112: `"question": "Cómo generar un enlace de rastreo temporal",`
- L113: `"answer": "[Contenido pendiente — Miguel editará]",`
- L114: `"keywords": ["cuenta espejo", "compartir vehículo", "enlace"],`
- L120: `"question": "Cómo elegir vehículos o grupos para compartir",`
- L121: `"answer": "[Contenido pendiente — Miguel editará]",`
- L122: `"keywords": ["alcance", "grupo", "selección"],`
- L128: `"question": "Cómo establecer la vigencia del enlace",`
- L129: `"answer": "[Contenido pendiente — Miguel editará]",`
- L130: `"keywords": ["expiración", "2 horas", "duración"],`
- L136: `"question": "Cómo revocar un enlace compartido",`
- L137: `"answer": "[Contenido pendiente — Miguel editará]",`
- L144: `"question": "Qué hacer si el enlace no abre",`
- L145: `"answer": "[Contenido pendiente — Miguel editará]",`
- L146: `"keywords": ["espejo expirado", "enlace inválido", "login"],`
- L159: `"question": "Cómo consultar las alertas del vehículo",`
- L160: `"answer": "[Contenido pendiente — Miguel editará]",`
- L167: `"question": "Cómo configurar notificaciones",`
- L168: `"answer": "[Contenido pendiente — Miguel editará]",`
- L175: `"question": "Qué significa una alerta de desconexión",`
- L176: `"answer": "[Contenido pendiente — Miguel editará]",`
- L177: `"keywords": ["batería", "desconexión", "sin señal"],`
- L183: `"question": "Cómo filtrar eventos por fecha y vehículo",`
- L184: `"answer": "[Contenido pendiente — Miguel editará]",`
- L198: `"question": "Cómo consultar y reproducir un recorrido",`
- L199: `"answer": "[Contenido pendiente — Miguel editará]",`
- L200: `"keywords": ["replay", "repetición", "ruta"],`
- L206: `"question": "Cómo descargar un reporte Excel",`
- L207: `"answer": "[Contenido pendiente — Miguel editará]",`
- L214: `"question": "Cómo consultar viajes y detenciones",`
- L215: `"answer": "[Contenido pendiente — Miguel editará]",`
- L222: `"question": "Por qué no se muestra la altitud",`
- L223: `"answer": "[Contenido pendiente — Miguel editará]",`
- L230: `"question": "Cómo interpretar velocidad y distancia",`
- L231: `"answer": "[Contenido pendiente — Miguel editará]",`
- L232: `"keywords": ["kilómetros", "km/h", "métricas"],`
- L240: `"name": "Pagos y Facturación",`
- L245: `"question": "Cómo consultar mi plan y fecha de vencimiento",`
- L246: `"answer": "[Contenido pendiente — Miguel editará]",`
- L247: `"keywords": ["plan", "pago", "suscripción"],`
- L253: `"question": "Cómo registrar o verificar un pago",`
- L254: `"answer": "[Contenido pendiente — Miguel editará]",`
- L255: `"keywords": ["facturación", "comprobante", "pagar"],`
- L261: `"question": "Qué ocurre si mi cuenta está suspendida",`
- L262: `"answer": "[Contenido pendiente — Miguel editará]",`
- L263: `"keywords": ["suspensión", "vencimiento", "cobro"],`
- L269: `"question": "Cómo solicitar ayuda sobre una factura",`
- L270: `"answer": "[Contenido pendiente — Miguel editará]",`
- L284: `"question": "No puedo iniciar sesión",`
- L285: `"answer": "[Contenido pendiente — Miguel editará]",`
- L288: `"contraseña",`
- L292: `"contraseña",`
- L300: `"question": "Cómo cambiar mi contraseña",`
- L301: `"answer": "[Contenido pendiente — Miguel editará]",`
- L302: `"keywords": ["seguridad", "clave", "contraseña"],`
- L308: `"question": "Cómo cerrar otras sesiones",`
- L309: `"answer": "[Contenido pendiente — Miguel editará]",`
- L310: `"keywords": ["revocación", "dispositivos", "sesión cerrada"],`
- L316: `"question": "Qué hacer si el mapa no carga",`
- L317: `"answer": "[Contenido pendiente — Miguel editará]",`
- L318: `"keywords": ["mapa blanco", "conexión", "navegador"],`
- L324: `"question": "Qué hacer si la ubicación no se actualiza",`
- L325: `"answer": "[Contenido pendiente — Miguel editará]",`
- L326: `"keywords": ["gps detenido", "sin señal", "actualización"],`
- L332: `"question": "Cómo contactar a soporte",`
- L333: `"answer": "[Contenido pendiente — Miguel editará]",`

### src/help/contentLoader.js

Sin cadenas con acentos o símbolos no ASCII.

### src/help/HelpPage.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/help/HelpWidget.css

Sin cadenas con acentos o símbolos no ASCII.

### src/help/HelpWidget.jsx

- L31: `map: "📍",`
- L32: `commands: "⚙️",`
- L33: `mirror: "🔗",`
- L34: `events: "🔔",`
- L35: `reports: "📊",`
- L36: `billing: "💳",`
- L37: `problems: "🛠️",`
- L246: `<Typography variant="caption">¿Te sirvió?</Typography>`
- L248: `aria-label={'Sí me sirvió: ${q.question}'}`
- L256: `👍`
- L259: `aria-label={'No me sirvió: ${q.question}'}`
- L267: `👎`
- L285: `<Tooltip title="¿Necesitas ayuda?">`
- L342: `Encuentra respuestas rápidas`
- L356: `placeholder="Busca: cortar motor, cuenta espejo, geocerca…"`
- L367: `aria-label="Limpiar búsqueda"`
- L390: `Sin conexión. Puedes consultar la ayuda guardada; WhatsApp`
- L416: `{i > 0 ? " · " : ""}`
- L433: `<Typography>No encontramos nada con esa búsqueda</Typography>`
- L435: `Prueba con «motor», «espejo», «geocerca» o habla con un`
- L495: `💬 Hablar con un asesor`
- L503: `? "Atención de lunes a sábado, 9:00 a 18:00"`

### src/help/search.js

- L47: `'Hola, necesito ayuda con VigilaTeh. Usuario: ${user || "Usuario"}. Pantalla: ${section}${missingQuery ? '. Busqué sin encontrar: ${missingQuery.slice(0, 160)}' : ""}',`

### src/mirror/mapStyle.js

Sin cadenas con acentos o símbolos no ASCII.

### src/mirror/MirrorHistory.jsx

- L77: `"Vehículos/Grupos",`
- L156: `<TableCell colSpan={6}>Aún no hay enlaces creados.</TableCell>`
- L183: `El enlace «{selected?.referenceName}» dejará de permitir acceso.`

### src/mirror/MirrorMap.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/mirror/MirrorShareModal.jsx

- L105: `{busy ? "Generando…" : "Generar enlace"}`
- L123: `Permite a terceros rastrear vehículos en tiempo real sin necesidad`
- L139: `<Tab value="vehicles" label="Seleccionar por Vehículo" />`
- L189: `["72", "3 días"],`
- L190: `["168", "7 días"],`
- L210: `<Typography variant="h3">Autorización &amp; Permisos</Typography>`
- L231: `Los enlaces espejo nunca permiten comandos ni cambios en vehículos.`

### src/mirror/MirrorVehiclesPanel.jsx

- L6: `aria-label="Vehículos compartidos"`

### src/mirror/MirrorViewPage.jsx

- L50: `setError("Enlace inválido o expirado");`
- L78: `: "Enlace inválido o expirado",`
- L92: `setNotice("No se pudo actualizar el enlace. Reintentando…");`
- L152: `: "No se pudo consultar el rango (máximo 7 días).",`
- L167: `<Typography>Solicita un nuevo enlace a quien lo compartió.</Typography>`
- L173: `<Typography>{notice || "Cargando enlace espejo…"}</Typography>`
- L202: `VigilaTeh · {data.referenceName}`
- L224: `<Typography variant="h3">Vehículos compartidos</Typography>`
- L247: `: "Sin posición disponible"}`
- L251: `: "Sin actualización"}`
- L257: `<Typography>Sin vehículos disponibles.</Typography>`
- L303: `{e.type} {e.alarm} · {new Date(e.eventTime).toLocaleString()}`
- L349: `["ignition", "Ignición"],`

### src/mirror/share.js

Sin cadenas con acentos o símbolos no ASCII.

### src/notifications/components/ConfigPanel.jsx

- L6: `Configuración para: {name || "selecciona un vehículo"}`

### src/notifications/components/EventHistory.jsx

- L45: `return <Alert severity="info">Sin eventos en las últimas 24 horas.</Alert>;`

### src/notifications/components/SystemAlerts.jsx

Sin cadenas con acentos o símbolos no ASCII.

### src/notifications/components/VehicleList.jsx

- L51: `label="Buscar vehículo o grupo…"`
- L96: `label={d.status === "online" ? "En línea" : "Fuera de línea"}`

### src/notifications/components/WhatsAppSettings.jsx

- L7: `Las preferencias de WhatsApp se comparten entre los vehículos`

### src/notifications/newestEvents.js

Sin cadenas con acentos o símbolos no ASCII.

### src/notifications/NotificationsPage.jsx

- L64: `message: "No se pudo cargar la configuración",`
- L77: `if (dirty && !window.confirm("Hay cambios sin guardar. ¿Descartarlos?"))`
- L161: `message: "Configuración guardada y verificada",`
- L167: `"No se pudo guardar. Revisa la configuración antes de reintentar.",`
- L177: `subtitle="Alertas y comunicación de tu flota, en un solo lugar"`
- L187: `<Alert severity="info">Sin vehículos disponibles.</Alert>`
- L208: `? "Selección individual"`
- L209: `: "Selección múltiple / Configuración en lote"}`
- L232: `!window.confirm("¿Descartar cambios sin guardar?")`
- L261: `GUARDAR CONFIGURACIÓN`

### src/notifications/WhatsAppConfig.jsx

- L2: `* IMPORTANTE: Esta página solo guarda preferencias en user.attributes.`
- L3: `* El envío real de WhatsApp depende de:`
- L7: `* Sin esos tres pasos, los mensajes NO se envían.`
- L315: `"Usa un número internacional válido, por ejemplo + seguido del código de país y número.",`

### src/settings/v2/AccountPage.jsx

- L135: `label: "IP de conexión",`
- L171: `subtitle="Gestiona tu sesión y seguridad"`
- L237: `title="Sesión actual"`
- L262: `["IP de conexión", data?.ip || "No disponible"],`
- L267: `" · " +`
- L271: `["Última actividad en esta pestaña", relative(activity)],`
- L289: `<SectionTitle title="Historial de sesiones (últimos 30 días)" />`
- L295: `emptyTitle="Aún no hay sesiones registradas"`
- L296: `emptySubtitle="Los accesos registrados aparecerán aquí."`
- L314: `Cambiar contraseña`
- L334: `Cerrar sesión`
- L381: `label="Teléfono"`
- L388: `helperText="Formato internacional: +52 y diez dígitos. Aquí recibirás la prueba de recordatorios."`
- L398: `title="Cambiar contraseña"`
- L419: `toast("Contraseña actualizada");`
- L423: `Cambiar contraseña`
- L432: `label="Contraseña actual"`
- L439: `label="Nueva contraseña"`
- L447: `label="Confirmar nueva contraseña"`
- L471: `"Sesiones cerradas. Los dispositivos desconectados deberán volver a iniciar sesión.",`
- L489: `title="Cerrar sesión"`
- L498: `Cerrar sesión`
- L508: `title="Historial completo · 30 días"`
- L526: `{detail?.user_agent || "No hay información de navegador."}`

### src/settings/v2/api.js

- L9: `throw new Error(value.error || "No se pudo completar la operación.");`
- L14: `{ label: "8 caracteres o más", valid: value.length >= 8 },`
- L15: `{ label: "Al menos una mayúscula", valid: /[A-Z]/.test(value) },`
- L16: `{ label: "Al menos un número", valid: /\d/.test(value) },`

### src/settings/v2/BillingSettings.jsx

- L92: `setFeedback("Configuración guardada");`
- L107: `? "Prueba simulada: no se envió ningún mensaje."`
- L108: `: "Prueba enviada. Revisa WhatsApp en el teléfono de tu cuenta.",`
- L144: `Se revisan las suscripciones por vencer, el día de vencimiento y`
- L145: `los días posteriores elegidos. Máximo un intento por usuario`
- L151: `label="Días antes"`
- L163: `label="Días después"`
- L167: `helperText="Hasta dos días separados por coma, por ejemplo: 3,7"`
- L188: `Guardar configuración`
- L195: `Enviar prueba a mi número`
- L199: `La prueba usa el teléfono guardado en tu cuenta y también cuenta`
- L200: `para el límite de 24 horas. La programación diaria se habilita`
- L209: `Últimos 20 recordatorios`
- L252: `Todavía no hay envíos registrados.`

### src/settings/v2/DevicesPage.jsx

- L26: `sedan: "Sedán",`
- L30: `"truck-box": "Camión de carga",`
- L32: `bus: "Autobús",`
- L33: `"truck-trailer": "Tractocamión",`
- L34: `crane: "Grúa",`
- L38: `"mining-truck": "Camión minero",`
- L54: `const sizeNames = ["Muy pequeño", "Pequeño", "Normal", "Grande", "Muy grande"];`
- L56: `'${sizeNames[vehicleSizes.indexOf(size)]} (${size === 1 ? "1.0" : size}×)';`
- L86: `if (!latest) throw new Error("El dispositivo ya no está disponible");`
- L125: `subtitle="Configura tipo, color y tamaño de cada vehículo"`
- L136: `label: "Vehículo",`
- L181: `label: "Última posición",`
- L185: `: "Sin posición",`
- L192: `online: "En línea",`
- L193: `offline: "Sin señal",`
- L218: `title={'Editar apariencia · ${editing?.name || ""}'}`
- L226: `{busy ? "Guardando…" : "Guardar"}`
- L237: `Tipo de vehículo`
- L241: `aria-label="Tipo de vehículo"`
- L296: `aria-label="Color del vehículo"`
- L324: `3 · Vista previa`
- L340: `alt="Tamaño normal"`
- L345: `Normal · 1.0×`
- L366: `4 · Tamaño del icono en el mapa`
- L368: `<Typography sx={{ mt: 1 }}>Tamaño: {sizeLabel(size)}</Typography>`
- L372: `aria-label="Tamaño del icono"`
- L380: `label: '${value}×',`

### src/settings/v2/PasswordStrength.jsx

- L21: `{r.valid ? "✓" : "○"} {r.label}`

### src/settings/v2/UsersPage.jsx

- L98: `? "Venció hace " + Math.abs(remaining) + " días"`
- L99: `: "Vence en " + remaining + " días"}`
- L180: `{ key: "vehicleCount", label: "Vehículos" },`
- L288: `label="Días adicionales"`
- L294: `La cuenta {action?.user.disabled ? "recuperará" : "perderá"}{" "}`

### src/settings/v2/UserWizard.jsx

- L36: `"Gestiona la operación de los vehículos asignados",`
- L45: `"Permite acciones sobre vehículos habilitados",`
- L49: `["export", "Exportar datos", "Muestra opciones de exportación de reportes"],`
- L192: `? "La cuenta quedó deshabilitada hasta completar la configuración. Puedes reintentar. "`
- L203: `{email} · {phone || "Sin teléfono configurado"}`
- L206: `{plans.find((p) => String(p.id) === plan)?.name || "Sin plan"} ·{" "}`
- L207: `{kind === "permanent" ? "Sin vencimiento" : expires} ·{" "}`
- L208: `{Object.keys(selected).length} vehículos`
- L218: `? "Configuración completada"`
- L220: `? "Vehículos y permisos"`
- L248: `toast("El navegador no permitió copiar", "error");`
- L263: `Atrás`
- L280: `? "Guardando…"`
- L303: `Comparte las credenciales por un canal seguro. La contraseña no se`
- L314: `"Datos básicos",`
- L315: `"Vehículos y permisos",`
- L316: `"Duración y plan",`
- L343: `label="Teléfono"`
- L352: `helperText="Formato internacional: +52 y diez dígitos. Se usa para avisos de WhatsApp."`
- L365: `? "Cancelar cambio de contraseña"`
- L366: `: "Cambiar contraseña"}`
- L373: `label="Contraseña temporal"`
- L382: `aria-label="Mostrar contraseña"`
- L398: `label="Confirmar contraseña"`
- L455: `<Typography variant="h3">Vehículos asignados</Typography>`
- L491: `{ key: "name", label: "Vehículo" },`
- L517: `emptySubtitle="No hay vehículos disponibles para asignar."`
- L557: `<Typography variant="h3">Duración de la cuenta</Typography>`
- L562: `["trial", "Trial 7 días"],`

### src/settings/v2/WhatsappStatusCard.jsx

- L110: `"No se pudo generar el código. Verifica que Evolution esté corriendo.",`
- L152: `close: "Desconectado — los mensajes de alertas no se envían",`
- L176: `? "No se pudo consultar Evolution en 5 segundos o su configuración no está disponible."`
- L198: `<Typography>Número: [número omitido]</Typography>`
- L201: `Última verificación:{" "}`
- L234: `Abre WhatsApp en el celular del número [número omitido]. Ve a Dispositivos`
- L235: `vinculados → Vincular dispositivo → Escanea este código.`
- L240: `<Typography>Generando código…</Typography>`
- L255: `alt="Código QR para vincular WhatsApp"`
- L260: `<Typography>Este código expira en {remaining} segundos</Typography>`
- L262: `El código se actualiza automáticamente cada 45 segundos.`
- L270: `<Button onClick={() => void generate()}>Actualizar código</Button>`
- L273: `El código expiró. Genera uno nuevo para continuar.`

## Verificación de esta entrega

Lint global y build/PWA verdes. Tres pruebas del guard aprobadas. Chrome real mediante Playwright: 54 recorridos de vistas y modales, en 1440, 375 y 414 px, sin mojibake en texto visible ni atributos accesibles, sin errores de runtime ni escrituras API. Datos locales simulados; no sustituye la confirmación final de Miguel en producción. Capturas en docs/screenshots/audit-utf8, con números de cuenta/destinatario ocultos.

Nginx: backup local con SHA-256 y copia remota nginx.conf.audit-20261011-150735.bak; charset utf-8 añadido únicamente en http. nginx -t y reload correctos; servicio active. No se cambiaron rutas, TLS, BFF ni sidecar.

Working tree: puerta omitida por autorización explícita del operador. Se conservan los 13 untracked originales y las cinco capturas preexistentes. E: disponía de 16.7 GB antes del build; Docker revisado sin necesidad de podar.

Revisión adicional: 12 comprobaciones aprobadas (espejo público con etiqueta accesible corregida, pasos de permisos/plan del wizard y Reactivar cuenta), en los tres anchos. Total: 66 comprobaciones. Todas usan datos simulados y cancelan los diálogos; cero comandos, mensajes o cambios de cuentas reales. Inspección visual adicional de capturas: Suspender en 375 px, Restablecer en escritorio y espejo público en 375 px.

Se repitieron 30 visitas de secciones con espera explícita al encabezado/canvas y al contenido cargado. Las capturas tempranas de Replay, Reportes y Video se reemplazaron. Evidencia definitiva: loaded-validation.json. Los 66 checks anteriores son comprobaciones automáticas de navegación/modales, no 66 inspecciones visuales manuales. Inspección visual adicional de Reportes móvil y Video escritorio. Sin mojibake, overflow horizontal ni errores de runtime en estos controles. Video conserva un filtro «All»: etiqueta heredada en inglés, no mojibake ni typo; mejora de localización pendiente.

## Guarda de publicación disparada

El frontend nuevo NO queda publicado: el script creó staging con modo 700 y rsync -a propagó ese modo al directorio web. La verificación sha256sum sin sudo falló por Permission denied. Se restauró inmediatamente el backup de esta fase y se detuvo la publicación, sin reintentos. Permisos restaurados 755, propietario 984:984, índice idéntico al backup por SHA-256 y árbol completo idéntico mediante rsync -acni --delete (sin diferencias). Smoke posterior: web200, server200, billing401. Nginx -t correcto y active; su cambio charset utf-8 ya había pasado su guarda y se conserva.

Corrección local completa, exportación completa y dos commits de implementación/documentación guardados. Pendiente republicar tras corregir el manejo de modos del staging. La confirmación final de Miguel debe realizarse después de esa nueva publicación; no se declara deploy exitoso ni verificación manual de estos textos en producción.
