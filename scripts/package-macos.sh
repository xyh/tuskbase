#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
client="$root/apps/client"
if [[ "$(uname -s)" != Darwin ]]; then
    echo 'macOS 安装包必须在 macOS 上构建' >&2
    exit 1
fi
cd "$client"
version="$(node -p "require('./package.json').version")"
product_name="$(node -p "require('./package.json').productName")"
npm run build
npm run make:mac:arm64
npm run make:mac:x64

mkdir -p "$HOME/Downloads"
for arch in arm64 x64; do
    source_file="$client/out/make/dmg/$arch/$product_name-$version-$arch.dmg"
    if [[ ! -f "$source_file" ]]; then
        echo "未找到安装包：$source_file" >&2
        exit 1
    fi
done
for arch in arm64 x64; do
    source_file="$client/out/make/dmg/$arch/$product_name-$version-$arch.dmg"
    destination="$HOME/Downloads/tuskbase-$version-$arch.dmg"
    cp -f "$source_file" "$destination"
    echo "安装包：$destination"
done
