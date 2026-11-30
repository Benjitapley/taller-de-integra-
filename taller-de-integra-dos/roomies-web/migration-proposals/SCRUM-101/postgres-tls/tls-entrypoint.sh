#!/usr/bin/env bash
# Based on the Kubero UCT PostgreSQL TLS guide.
set -euo pipefail
umask 077

if [[ ${1:-} != postgres || ${TLS_REQUIRED:-} != true ]]; then
    echo 'Se requiere el comando postgres con TLS obligatorio.' >&2
    exit 1
fi
if [[ -z ${TLS_CERT_B64:-} || -z ${TLS_KEY_B64:-} ]]; then
    echo 'Falta el certificado o la clave TLS del servidor.' >&2
    exit 1
fi

tls_dir=/tmp/postgresql-tls
run_dir=/tmp/postgresql-run
mkdir -p "$tls_dir" "$run_dir"
printf '%s' "$TLS_CERT_B64" | base64 -d > "$tls_dir/server.crt"
printf '%s' "$TLS_KEY_B64" | base64 -d > "$tls_dir/server.key"
unset TLS_CERT_B64 TLS_KEY_B64

# Official image initialization uses the local socket. TCP always needs TLS.
cat > "$tls_dir/pg_hba.conf" <<'HBA'
local   all  all         trust
hostssl all  all  all    scram-sha-256
HBA
chmod 700 "$tls_dir"
chmod 600 "$tls_dir/server.key"
chmod 644 "$tls_dir/server.crt" "$tls_dir/pg_hba.conf"
chmod 3775 "$run_dir"
if [[ $(id -u) == 0 ]]; then
    chown postgres:postgres "$tls_dir" "$tls_dir"/{server.crt,server.key,pg_hba.conf} "$run_dir"
fi

exec docker-entrypoint.sh "$@" \
    -c port=5432 -c unix_socket_directories="$run_dir" \
    -c ssl=on -c ssl_min_protocol_version=TLSv1.2 \
    -c ssl_cert_file="$tls_dir/server.crt" -c ssl_key_file="$tls_dir/server.key" \
    -c hba_file="$tls_dir/pg_hba.conf"
