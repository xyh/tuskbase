# macOS 打包流程

## 一、范围

tuskbase 只有 Electron Client，没有独立网页端。Renderer 开发服务器仅用于开发，不是交付入口。本流程在 macOS 上生成 arm64 和 x64 安装包，不上传、不自动升版、不提交或推送 Git，也不签名或公证。

## 二、执行

安装 Node.js 22.19 或更新版本，并在 `apps/client` 执行 `npm install`。在项目根目录执行：

```sh
./scripts/package-macos.sh
```

脚本使用 `apps/client/package.json` 的现有版本，先构建 Renderer，再用 Electron Forge 分别生成两个架构的 DMG。完成后复制到：

- `~/Downloads/tuskbase-<version>-arm64.dmg`
- `~/Downloads/tuskbase-<version>-x64.dmg`

同名文件会被覆盖。中间产物位于 `apps/client/out/`，不纳入 Git。首次构建可能需要下载对应架构的 Electron。

## 三、使用注意

安装包未签名或公证，macOS 可能阻止打开。DMG 内附有“应用打不开看这里.txt”，说明允许打开和移除隔离属性的操作。请确认文件来源后，在系统设置中允许打开；若系统提示文件已损坏，可在确认来源后移除安装包的隔离属性，再重新挂载：

```sh
xattr -d com.apple.quarantine ~/Downloads/tuskbase-<version>-arm64.dmg
```

x64 安装包使用对应的文件名。此操作只适用于确认可信的本地安装包。
