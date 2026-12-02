# macOS 打包流程

## 一、范围

Tuskbase 只有 Electron Client，没有独立网页端。Renderer 开发服务器仅用于开发，不是交付入口。本流程在 macOS 上生成 arm64 和 x64 安装包，成功后提交代码并推送当前 Git 分支的上游仓库。不上传安装包，不自动升版，也不签名、公证或部署服务。

## 二、执行

安装 Node.js 22.19 或更新版本，并在 `apps/client` 执行 `npm install`。发版前更新版本号及 lockfile、完成回归测试，并检查全部待提交改动，确保没有凭据、个人配置或构建产物。当前分支须已配置可用的上游仓库。

在项目根目录执行：

```sh
./scripts/package-macos.sh
```

脚本使用 `apps/client/package.json` 的现有版本，先构建 Renderer，再用 Electron Forge 分别生成两个架构的 DMG。两个 DMG 均通过`hdiutil verify`后复制到：

- `~/Downloads/tuskbase-<version>-arm64.dmg`
- `~/Downloads/tuskbase-<version>-x64.dmg`

同名文件会被覆盖，复制后逐一校验内容一致。中间产物位于 `apps/client/out/`，不纳入 Git。首次构建可能需要下载对应架构的 Electron。

两个架构都成功后，脚本执行`git add -A`，将当前仓库的全部待提交改动以`🚀 Release Tuskbase <version>`提交，再执行普通`git push`。无改动时不创建空提交，但仍推送已有提交。打包、校验或复制失败时不提交；推送失败会明确报错，安装包和本地提交保留，修复远端访问后执行`git push`即可，无需重新打包。

此步骤只同步当前仓库的代码，不处理独立Proxy仓库，也不代表Proxy服务已部署。

## 三、使用注意

安装包未签名或公证，macOS 可能阻止打开。DMG 内附有“应用打不开看这里.txt”，说明允许打开和移除隔离属性的操作。请确认文件来源后，在系统设置中允许打开；若系统提示文件已损坏，可在确认来源后移除安装包的隔离属性，再重新挂载：

```sh
xattr -d com.apple.quarantine ~/Downloads/tuskbase-<version>-arm64.dmg
```

x64 安装包使用对应的文件名。此操作只适用于确认可信的本地安装包。
