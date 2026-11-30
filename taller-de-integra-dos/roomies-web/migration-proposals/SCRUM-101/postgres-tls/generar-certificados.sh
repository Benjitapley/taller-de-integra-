#!/usr/bin/env bash
# Run in a private directory outside the repository, using Linux or WSL.
set -euo pipefail
umask 077

if [[ $# != 3 ]]; then
    echo "Uso: bash $0 <app> <pipeline> <fase>" >&2
    exit 1
fi
for label in "$@"; do
    if [[ ! $label =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]]; then
        echo 'Nombre DNS inválido.' >&2
        exit 1
    fi
done
service="$1-kuberoapp"
namespace="$2-$3"
if (( ${#service} > 63 || ${#namespace} > 63 )); then
    echo 'Nombre DNS demasiado largo.' >&2
    exit 1
fi
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo 'Genera los certificados fuera del repositorio.' >&2
    exit 1
fi
output="certs-$1"
mkdir -m 700 -- "$output"
cd -- "$output"

# Git Bash must pass OpenSSL subjects literally instead of converting paths.
export MSYS2_ARG_CONV_EXCL='/CN='
openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
    -keyout ca.key -out ca.crt -subj "/CN=$1 CA" \
    -addext 'basicConstraints=critical,CA:TRUE' \
    -addext 'keyUsage=critical,keyCertSign,cRLSign'
openssl req -newkey rsa:2048 -nodes -keyout server.key -out server.csr -subj "/CN=$service"
cat > server.ext <<EOF
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:$service,DNS:$service.$namespace,DNS:$service.$namespace.svc,DNS:$service.$namespace.svc.cluster.local
EOF
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
    -days 825 -extfile server.ext -out server.crt
openssl verify -purpose sslserver -verify_hostname "$service" -CAfile ca.crt server.crt
base64 < server.crt | tr -d '\r\n' > TLS_CERT_B64.txt
base64 < server.key | tr -d '\r\n' > TLS_KEY_B64.txt
rm -- server.csr server.ext ca.srl
printf 'Certificados preparados en %s para %s:80.\n' "$output" "$service"
