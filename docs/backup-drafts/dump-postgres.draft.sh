#!/usr/bin/env bash
# BORRADOR INERTE: no copiar/programar en server. Fase 2, no autorizada ejecucion.
printf '%s\n' 'BLOQUEADO: requiere revision y aprobacion explicita de Fase 3.' >&2
exit 64

# RECETAS COMENTADAS; adaptar rol/base/ruta/version sin passwords en argv.
# Implementacion futura: umask 077; flock; preflight disco y binarios; manifests.
# Obtener baseline y pg_dump desde el MISMO snapshot exportado, no implementado.
# PG16 Traccar, DB completa incluye CRM. Peer auth existente si verificado:
# sudo -u postgres /usr/pgsql-16/bin/pg_dump --format=custom --compress=3 \
#   --lock-wait-timeout=5s --snapshot="$TRACCAR_SNAPSHOT" --dbname=traccar \
#   | age -R "$RECIPIENTS_FILE" -o "$RUN_DIR/traccar.dump.age.partial"
# Requiere pipefail + comprobar todos exits antes de publicar .partial como valido.
# PG15 Evolution: confirmar primero nombre de container/usuario/base y auth local:
# docker exec evolution-postgres pg_dump --format=custom --compress=3 \
#   --lock-wait-timeout=5s --username="$EVOLUTION_DB_USER" \
#   --dbname="$EVOLUTION_DB_NAME" \
#   | age -R "$RECIPIENTS_FILE" -o "$RUN_DIR/evolution.dump.age.partial"
# Globals por cluster: pg_dumpall --globals-only --no-role-passwords | age ...
# No usar docker inspect completo, set -x, URI con password o volcados por stdout.
# Guardar tiempos/versions/checksums, verificar destino, no borrar copia anterior.
