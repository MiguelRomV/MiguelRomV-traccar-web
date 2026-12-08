# QA local del refactor

No apunta a producción. Requiere entorno local preparado, Python 3, Node, Docker y Playwright. Las cuentas son ficticias; ninguna prueba envía mensajes reales. Mantener DRY_RUN=true. La DB restaurada traccar_local se conserva; el smoke usa traccar_refactor_test separada.

1. Desde repo, crear work/ en una ubicación gitignored o trabajar desde la carpeta de scratch de Codex. No agregar test-fixture.json: contiene credenciales locales.
2. setup-test-users.py se ejecuta solo sobre una DB Traccar nueva, sin usuarios. Crea un admin, dos clientes y dos dispositivos con permisos distintos. Guarda fixture en work/test-fixture.json sin imprimir credenciales. No ejecutar en una DB poblada.
3. node --test deploy/crm-api/api.test.js: pruebas de autorización e identidad con upstream simulado.
4. python scripts/qa/backend-integration.py: necesita fixture con usuarios habilitados y sidecar local en 8090, Traccar en 18082; crea/modifica suscripciones y datos ficticios de prueba. No comparar estos datos sintéticos con producción. La preparación de usuarios es independiente de las migraciones del sidecar.
5. Para navegador: iniciar Vite en 3001 y servidor del preview icons en 4174. Instalar/resolver Playwright mediante PLAYWRIGHT_MODULE si no está disponible en node_modules. Los scripts actuales usan Chrome en Windows; adaptar executablePath en otra plataforma.
6. node scripts/qa/ui-smoke.cjs y node scripts/qa/check-icons.cjs. Capturas contienen únicamente datos ficticios.

La prueba integrada valida MRR, fin de mes, extender, DRY_RUN, login deshabilitado y sesión activa, reactivación, conservación de atributos, auditoría, historial aislado y retención 90 días. El smoke de rutas valida menús, redirecciones y 200/403 de KPIs. Revisar JSON de resultados de scratch y reportar cualquier console error, aunque el proceso termine en cero.

Configuración de producción pendiente: cuenta de servicio Traccar, upstream para /api/billing y /api/commands/history, TRUST_PROXY limitado al proxy real, VITE_SUPPORT_URL y transporte SMTP/WhatsApp. No se cambió Nginx; su configuración actual solo enruta /api/crm al sidecar. Requiere decisión separada de despliegue.

Compatibilidad Bearer: Traccar 6.15.3 valida el token para /api/session mediante query token en la llamada interna del sidecar. No registrar esa URL; revisar redacción de logs de acceso upstream antes de desplegar. El sidecar devuelve errores genéricos y no imprime tokens. Fuente: código oficial SessionResource.java del tag v6.15.3.
