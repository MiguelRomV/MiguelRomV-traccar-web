# Capturas — siete fixes, 15 de octubre

Las pantallas audit, georoute, vehicle-edit, notifications-all y manager/* usan fixtures locales en Chrome/Playwright, 1440/375/414. Los archivos *-qa.json describen las operaciones probadas. No contienen una sesión productiva ni datos de clientes reales. Las descargas audit-*.csv/pdf son reportes ficticios.

comparison-audit-*.png y comparison-georoutes-*.png comparan el QA del 14 de octubre contra el build actual. No representan comparación con imágenes del usuario: las imágenes mencionadas en el texto no se adjuntaron. Los HTML conservan las referencias a los PNG originales del repositorio.

production-*.png y production-public-qa.json sí corresponden al login público productivo, con credenciales vacías y sin escrituras. No demuestran pantallas autenticadas. Los avisos verdes visibles en alguna captura de Georutas son los toasts normales de recálculo de la interacción probada.
