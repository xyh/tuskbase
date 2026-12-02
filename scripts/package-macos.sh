#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
client="$root/apps/client"
if [[ "$(uname -s)" != Darwin ]]; then
    echo 'macOS 安装包必须在 macOS 上构建' >&2
    exit 1
fi
git -C "$root" rev-parse --verify '@{upstream}' >/dev/null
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
    hdiutil verify "$source_file"
done
for arch in arm64 x64; do
    source_file="$client/out/make/dmg/$arch/$product_name-$version-$arch.dmg"
    destination="$HOME/Downloads/tuskbase-$version-$arch.dmg"
    cp -f "$source_file" "$destination"
    cmp "$source_file" "$destination"
    echo "安装包：$destination"
done

# 两个架构均构建、校验和复制成功后，才提交并推送当前仓库的代码。
git -C "$root" add -A
git -C "$root" diff --cached --check
if ! git -C "$root" diff --cached --quiet; then
    git -C "$root" commit -m "🚀 Release Tuskbase $version"
fi
if ! git -C "$root" push; then
    echo '安装包已生成，但代码推送失败；请排查远端访问后执行 git push，无需重新打包。' >&2
    exit 1
fi
echo "发版完成：Tuskbase ${version}，代码已推送到远端仓库"
