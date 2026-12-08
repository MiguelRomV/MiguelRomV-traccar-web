\## VIGILATEH-REGLAS

\- Trabaja de forma autónoma: no hagas preguntas. Ante ambigüedad elige la opción más segura y anótala en el reporte final.

\- Producción en Oracle: solo lectura salvo que la tarea diga lo contrario. Nunca borres datos, nunca imprimas secretos (.env, tokens, contraseñas); enmascáralos.

\- Ahorro de tokens: usa rg/grep/head/tail/wc para filtrar en vez de abrir archivos completos; edita con parches puntuales o sed, no reescribas archivos; limita logs (tail -n 100) y SQL (LIMIT, COUNT); delega exploración amplia a subagentes; no repitas contenido de archivos en tu respuesta.

\- Antes de cambiar código: crea rama desde feat/super-admin-multitenant, corre lint/tests existentes y confirma que pasan después.

\- Reporte final (máx. 25 líneas): qué hiciste, archivos tocados, pruebas ejecutadas, pendientes o dudas, cómo revertir.

