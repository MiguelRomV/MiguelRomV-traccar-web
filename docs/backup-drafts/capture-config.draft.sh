#!/usr/bin/env bash
# BORRADOR INERTE: no modifica servicios, no copia datos ni revela secretos.
printf '%s\n' 'BLOQUEADO: coherencia n8n/sesiones y destino pendientes de aprobacion.' >&2
exit 64

# RECETAS COMENTADAS, confirmar flags con n8n 2.39.8 antes de implementar.
# docker exec n8n n8n export:workflow --all --output=/tmp/workflows.json
# docker exec n8n n8n export:credentials --all --output=/tmp/credentials.json
# Nunca --decrypted. Cifrar exports al recibirlos y no imprimir contenido.
# Esas recetas escriben en container: no ejecutadas ni autorizadas en Fase 2.
# DB completa: si SQLite, online backup API, NO tar de database.sqlite viva.
# Si PG, dump propio; custom nodes, binarios y clave original tambien necesarios.
# Config allowlist con rutas reales revisadas, archivo lista privado fuera del repo:
# sudo tar --acls --xattrs --numeric-owner -C / -cf - \
#   --files-from="$PRIVATE_ALLOWLIST" \
#   | age -R "$RECIPIENTS_FILE" -o "$RUN_DIR/config.tar.age.partial"
# Allowlist no incluye PGDATA vivo ni SQLite vivo; sesiones requieren coherencia.
# No modificar .env/keys. Almacenarlas solo cifradas, no logs/salida de consola.
# Checksums ciphertext y verificacion destino; captura no sustituye prueba restore.
