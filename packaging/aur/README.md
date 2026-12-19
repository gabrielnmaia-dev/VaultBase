# Pacote AUR `vaultbase-bin`

Este diretório contém o `PKGBUILD` para o pacote `vaultbase-bin` no AUR
(Arch User Repository). O pacote é construído a partir do `.deb` da release
publicada no GitHub, não do código fonte.

## Estrutura

```
packaging/aur/vaultbase-bin/
├── PKGBUILD       # receita de construção do pacote
├── .SRCINFO       # metadados gerados por `makepkg --printsrcinfo`
└── README.md      # este arquivo
```

## Pré-requisitos para build local

- `base-devel` (makepkg, pacman, etc.)
- `namcap` (para validar o pacote)

## Como publicar no AUR (manual)

O push para `aur.archlinux.org` é **manual** pelo mantenedor. Nenhuma chave
SSH do AUR deve estar no CI.

```bash
# 1. Clone o repositório do AUR (primeira vez)
git clone ssh://aur@aur.archlinux.org/vaultbase-bin.git
cd vaultbase-bin

# 2. Copie os arquivos deste diretório para o clone do AUR
cp /caminho/do/VaultBase/packaging/aur/vaultbase-bin/PKGBUILD .
cp /caminho/do/VaultBase/packaging/aur/vaultbase-bin/.SRCINFO .

# 3. Verifique o PKGBUILD
makepkg --printsrcinfo > .SRCINFO  # regenere se necessario
makepkg --skipinteg                # teste de construcao local
namcap PKGBUILD                    # valide o PKGBUILD
namcap vaultbase-bin-*.pkg.tar.zst # valide o pacote

# 4. Commit e push para o AUR
git add PKGBUILD .SRCINFO
git commit -m "vaultbase-bin 0.1.0-1"
git push
```

## Como atualizar para uma nova versão

```bash
# 1. Espere a release ser publicada no GitHub (tag v<versao>)
#    O CI do release.yml publica a release com SHA256SUMS.txt.

# 2. Rode o script de atualizacao:
./scripts/update_pkgbuild.sh 0.2.0

# 3. Isso atualiza pkgver, pkgrel=1 e sha256sums no PKGBUILD,
#    e regenera o .SRCINFO.

# 4. Teste localmente:
cd packaging/aur/vaultbase-bin
makepkg --skipinteg
namcap PKGBUILD
namcap vaultbase-bin-*.pkg.tar.zst

# 5. Push manual para o AUR (sem chave SSH no CI)
git add PKGBUILD .SRCINFO
git commit -m "vaultbase-bin 0.2.0-1"
git push
```

## Notas sobre dependências

As `depends` são derivadas do `control` do `.deb` construído pelo Tauri
(`dpkg-deb -I`) e de `ldd` dos binários:

| Dep do .deb | Pacote do Arch | Motivo |
|---|---|---|
| libgtk-3-0 | gtk3 | Interface do Tauri (WebKitGTK) |
| libwebkit2gtk-4.1-0 | webkit2gtk-4.1 | Webview do Tauri |
| (do .deb) | libsecret | Plugin store do Tauri |
| (do ldd) | openssl | Sidecar Python (PyInstaller) |

Opcional em `optdepends`:
- `fuse2`: necessário para executar o AppImage (alternativa ao .deb)

## Licença e checksums

O campo `license` do PKGBUILD é `GPL-3.0-only` (conforme `LICENSE`).
O `sha256sums` é preenchido por `scripts/update_pkgbuild.sh` a partir do
`SHA256SUMS.txt` da release; antes da primeira release ele fica como `SKIP`.

> Alternativa sem AUR: o workflow de release também publica um pacote Arch
> nativo (`vaultbase-bin-<versão>-1-x86_64.pkg.tar.zst`) construído no job
> `build-arch`. Instale com `sudo pacman -U <arquivo>`.
