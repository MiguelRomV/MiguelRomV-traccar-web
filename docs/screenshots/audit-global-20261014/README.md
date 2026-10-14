# Capturas de Auditoría y paneles

QA local del build de entrega mediante Chrome/Playwright en 1440, 375 y 414 px. Las API de estas capturas usan fixtures ficticios, no datos ni sesión de producción. Los tests HTTP/Postgres independientes prueban autorización y persistencia reales en la base aislada.

comparison-*.png compara Geocercas con los seis paneles. Se reutilizan tipografía del tema, encabezado h6, Paper, Toolbar y Divider. Los controles y columnas responden a la función de cada panel; no se cambian navegación ni controles del mapa. qa.json contiene los resultados de interacción. Los archivos audit-*.csv/pdf son descargas de la sesión QA con fixtures. Las capturas production-*.png y production-public-qa.json, si existen, verifican el login público desplegado sin introducir credenciales.
