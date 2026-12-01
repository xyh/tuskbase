# 开发与验证

## 一、Client

在项目根目录运行 `./scripts/client.sh`，会同时启动 Renderer 开发服务并打开 Electron。首次运行前在 `apps/client` 执行 `npm install`。单独运行 Renderer 可用 `npm run start:renderer`；构建与类型检查分别使用 `npm run build` 和 `npm run typecheck`。

### 1.1 启动与停止

统一通过项目根目录的`./scripts/client.sh`启动，或在`apps/client`执行`npm run start`，不要另起一套临时启动命令。开发页面固定为`http://127.0.0.1:31013`，不要替换为`localhost`或其他端口，否则会读到不同的Local Storage。

停止时，先在开发版应用中按`Cmd+Q`退出，再在启动终端按`Ctrl+C`结束开发服务。macOS关闭窗口不等于退出应用。后台启动的实例应先确认进程属于本项目，再停止对应的Electron和开发服务；不要按进程名批量关闭其他项目或正式版。重新启动前确认旧开发进程已退出、31013端口已释放。

启动日志会输出开发数据目录。重启后检查目录不变，并确认设置中的连接仍在。

### 1.2 数据目录

未打包运行时，主进程在初始化前将`userData`固定为系统应用数据目录下的`tuskbase-dev`。macOS上为`~/Library/Application Support/tuskbase-dev`。正式版沿用Electron默认行为，当前目录为`~/Library/Application Support/tuskbase`，本开发配置不改变正式版行为。

连接、标签、布局和保存的查询使用Local Storage，保存在用户数据目录下，不在应用包内。修改`name`、`productName`或打包配置时，保留开发目录约定和开发页面地址；不要让开发版与正式版共用数据目录。

旧开发版曾使用`~/Library/Application Support/@tuskbase/client`。需要恢复旧数据时，退出所有使用旧目录和目标目录的开发实例，先备份目标目录，再将旧目录下的`Local Storage`复制到`tuskbase-dev`下。目标已有数据时不要直接覆盖；迁移后重启检查连接，保留旧目录直到确认恢复。存储中包含明文凭据，不要提交到Git或粘贴进日志。

## 二、Proxy

Proxy 是同级独立项目 `tuskproxy`，配置和测试方法见其 README。生产环境不得直接使用本机开发的静态 Token 配置。
