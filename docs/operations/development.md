# 开发与验证

## 一、Client

在项目根目录运行 `./scripts/client.sh`，会同时启动 Renderer 开发服务并打开 Electron。首次运行前在 `apps/client` 执行 `npm install`。单独运行 Renderer 可用 `npm run start:renderer`；构建与类型检查分别使用 `npm run build` 和 `npm run typecheck`。

### 1.1 启动与停止

统一通过项目根目录的`./scripts/client.sh`启动，或在`apps/client`执行`npm run start`，不要另起一套临时启动命令。开发页面固定为`http://127.0.0.1:31013`，不要替换为`localhost`或其他端口，否则会读到不同的Local Storage。

停止时，先在开发版应用中按`Cmd+Q`退出，再在启动终端按`Ctrl+C`结束开发服务。macOS关闭窗口不等于退出应用。后台启动的实例应先确认进程属于本项目，再停止对应的Electron和开发服务；不要按进程名批量关闭其他项目或正式版。重新启动前确认旧开发进程已退出、31013端口已释放。

启动日志会输出开发数据目录。重启后检查目录不变，并确认设置中的连接仍在。

### 1.2 数据目录

正式版应用名为`Tuskbase`，开发版为`Tuskbase Dev`。主进程在初始化前根据应用名称设置独立的`userData`目录；macOS上分别为`~/Library/Application Support/Tuskbase`和`~/Library/Application Support/Tuskbase Dev`。

产品名称统一定义在`apps/client/package.json`的`productName`中，开发版追加` Dev`。主进程名称、数据目录与打包应用名从该配置派生；包名、命令和仓库名保持小写。更改命名后使用对应目录，不自动迁移旧数据。

连接、标签、布局和保存的查询使用Local Storage，SQL执行记录使用IndexedDB，均保存在用户数据目录下，不在应用包内。开发版与正式版不共用数据。存储中包含明文凭据，不要提交到Git或粘贴进日志。

## 二、Proxy

Proxy 是同级独立项目 `tuskproxy`，配置和测试方法见其 README。生产环境不得直接使用本机开发的静态 Token 配置。
