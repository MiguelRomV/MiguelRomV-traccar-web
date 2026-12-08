#!/usr/bin/env bash
# BORRADOR INERTE: prohibido restaurar hacia produccion.
printf '%s\n' 'BLOQUEADO: requiere Fase 3 aprobada y destino aislado verificado.' >&2
exit 64

# RECETAS COMENTADAS: equipo externo aislado, sin acceso a prod/WhatsApp/GPS.
# Primero checksum ciphertext descargado y clave custodiada fuera de server:
# sha256sum --check SHA256SUMS
# age --decrypt -i "$OFFLINE_IDENTITY_FILE" -o traccar.dump traccar.dump.age
# pg_restore --list traccar.dump > traccar.toc.txt
# SOLO PG16 local/nuevo; DB precreada aislada, rol ensayo local:
# pg_restore --host=127.0.0.1 --port=55432 --dbname=vigilateh_restore_test \
#   --username=restore_test --no-owner --no-privileges \
#   --exit-on-error --single-transaction traccar.dump
# Evolution: PG15 aislado en puerto distinto, mismo procedimiento.
# Capturar COUNT de tc_positions/users/devices/events y todas tc_crm_*.
# Comparar contra baseline mismo snapshot; validar FKs, secuencias y versiones.
# n8n: DB+key/binarios/config, workflows desactivados y egreso bloqueado.
# Evolution: NO arrancar sesiones hacia WhatsApp real ni enviar prueba a clientes.
# No --clean, no URI de produccion, no reinicio de server. Registrar RPO/RTO.
