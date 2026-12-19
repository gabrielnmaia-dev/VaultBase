#!/usr/bin/env bash
# Atualiza o PKGBUILD do AUR vaultbase-bin com a versao e hash da release publicada.
#
# Uso:
#   ./scripts/update_pkgbuild.sh <versao>
#
# Exemplo:
#   ./scripts/update_pkgbuild.sh 0.1.0
#
# Este script:
#   1. Baixa o SHA256SUMS.txt da release publicada no GitHub.
#   2. Extrai o sha256 do arquivo .deb correspondente.
#   3. Atualiza pkgver, pkgrel=1 e sha256sums no PKGBUILD.
#   4. Regenera o .SRCINFO com `makepkg --printsrcinfo`.
#
# NAO coloca chave SSH do AUR aqui. O push para aur.archlinux.org e feito
# manualmente pelo mantenedor.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "Uso: $0 <versao>" >&2
  echo "Exemplo: $0 0.1.0" >&2
  exit 1
fi

VERSION="$1"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PKGBUILD="${ROOT_DIR}/packaging/aur/vaultbase-bin/PKGBUILD"
SRCINFO="${ROOT_DIR}/packaging/aur/vaultbase-bin/.SRCINFO"
DEB_NAME="vaultbase-${VERSION}-amd64.deb"
RELEASE_URL="https://github.com/gabrielnmaia-dev/VaultBase/releases/download/v${VERSION}"
CHECKSUMS_URL="${RELEASE_URL}/SHA256SUMS.txt"

if [[ ! -f "${PKGBUILD}" ]]; then
  echo "ERRO: PKGBUILD nao encontrado em ${PKGBUILD}" >&2
  exit 1
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "ERRO: curl nao encontrado." >&2
  exit 1
fi

echo "Baixando SHA256SUMS.txt da release v${VERSION} ..."
CHECKSUMS="$(curl -fsSL "${CHECKSUMS_URL}" 2>/dev/null || true)"
if [[ -z "${CHECKSUMS}" ]]; then
  echo "ERRO: nao foi possivel baixar ${CHECKSUMS_URL}" >&2
  echo "Certifique-se de que a release v${VERSION} foi publicada no GitHub." >&2
  exit 1
fi

# Extrai o sha256 do .deb correspondente
DEB_HASH="$(echo "${CHECKSUMS}" | grep "${DEB_NAME}" | awk '{print $1}')"
if [[ -z "${DEB_HASH}" ]]; then
  echo "ERRO: nao foi possivel encontrar o hash de ${DEB_NAME} no SHA256SUMS.txt" >&2
  echo "${CHECKSUMS}" >&2
  exit 1
fi

echo "Hash do ${DEB_NAME}: ${DEB_HASH}"

# Atualiza pkgver, pkgrel e sha256sums no PKGBUILD
sed -i "s/^pkgver=.*/pkgver=${VERSION}/" "${PKGBUILD}"
sed -i "s/^pkgrel=.*/pkgrel=1/" "${PKGBUILD}"
# Substitui a linha sha256sums (que pode ter CHANGEME ou um hash anterior)
sed -i "s/^sha256sums=.*/sha256sums=('${DEB_HASH}')/" "${PKGBUILD}"

echo "PKGBUILD atualizado: pkgver=${VERSION}, pkgrel=1, sha256sums=${DEB_HASH}"

# Regenera o .SRCINFO
if command -v makepkg >/dev/null 2>&1; then
  echo "Regenerando .SRCINFO ..."
  (cd packaging/aur/vaultbase-bin && makepkg --printsrcinfo > .SRCINFO)
  echo ".SRCINFO regenerado."
else
  echo "AVISO: makepkg nao encontrado. Rode 'makepkg --printsrcinfo' manualmente em packaging/aur/vaultbase-bin/ para gerar o .SRCINFO." >&2
fi

echo "Concluido. Agora faça o push manual para o AUR (sem chave SSH no CI)."
