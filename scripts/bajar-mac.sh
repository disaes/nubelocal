#!/bin/sh
# Baja las piezas del motor de Mac a recursos/mac (Colima, Lima, Docker CLI y Compose), de sus releases oficiales.
#   sh scripts/bajar-mac.sh arm64|x64
# Lo usa la prueba de compatibilidad en GitHub Actions; en un Mac sirve igual. Deja las versiones en
# recursos/mac/VERSIONES.txt (van en el aviso de licencias).
set -eu
ARCH="${1:-$(uname -m)}"
case "$ARCH" in
  arm64|aarch64) LIMA=arm64; COLIMA=arm64; DOCKER=aarch64; COMPOSE=aarch64 ;;
  x64|x86_64) LIMA=x86_64; COLIMA=x86_64; DOCKER=x86_64; COMPOSE=x86_64 ;;
  *) echo "Arquitectura desconocida: $ARCH"; exit 2 ;;
esac
# versiones fijas: subir a mano, probando antes en la prueba de compatibilidad
V_COLIMA="${V_COLIMA:-v0.8.1}"
V_LIMA="${V_LIMA:-1.0.7}"
V_DOCKER="${V_DOCKER:-27.5.1}"
V_COMPOSE="${V_COMPOSE:-v2.32.4}"

RAIZ="$(cd "$(dirname "$0")/.." && pwd)/recursos/mac"
rm -rf "$RAIZ"; mkdir -p "$RAIZ/bin" "$RAIZ/share"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
bajar() { curl -fsSL --retry 3 -o "$2" "$1" || { echo "No se pudo bajar $1"; exit 3; }; }

bajar "https://github.com/abiosoft/colima/releases/download/$V_COLIMA/colima-Darwin-$COLIMA" "$RAIZ/bin/colima"
bajar "https://github.com/lima-vm/lima/releases/download/v$V_LIMA/lima-$V_LIMA-Darwin-$LIMA.tar.gz" "$T/lima.tgz"
mkdir -p "$T/lima"; tar -xzf "$T/lima.tgz" -C "$T/lima"
# Colima busca «lima» (el envoltorio de shell) además de limactl
cp "$T/lima/bin/limactl" "$T/lima/bin/lima" "$RAIZ/bin/"
cp -R "$T/lima/share/lima" "$RAIZ/share/lima"
bajar "https://download.docker.com/mac/static/stable/$DOCKER/docker-$V_DOCKER.tgz" "$T/docker.tgz"
tar -xzf "$T/docker.tgz" -C "$T"; cp "$T/docker/docker" "$RAIZ/bin/docker"
bajar "https://github.com/docker/compose/releases/download/$V_COMPOSE/docker-compose-darwin-$COMPOSE" "$RAIZ/bin/docker-compose"
chmod +x "$RAIZ/bin/"*
# compose también como plugin («docker compose»), por si algo lo llama así
mkdir -p "$RAIZ/cli-plugins"; cp "$RAIZ/bin/docker-compose" "$RAIZ/cli-plugins/docker-compose"

printf 'Colima %s (MIT)\nLima %s (Apache-2.0)\nDocker CLI %s (Apache-2.0)\nDocker Compose %s (Apache-2.0)\nArquitectura %s\n' \
  "$V_COLIMA" "$V_LIMA" "$V_DOCKER" "$V_COMPOSE" "$ARCH" > "$RAIZ/VERSIONES.txt"
cat "$RAIZ/VERSIONES.txt"
ls -la "$RAIZ/bin"
