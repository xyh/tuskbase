# Tuskbase

PostgreSQL 工作台 Client，支持直连 PostgreSQL，也可通过 HTTP 协议连接独立的 tuskproxy 或兼容 Proxy。当前只有 Electron Client，没有独立网页端。

## 运行

在 `apps/client` 执行：

```sh
npm install
npm run start
```

在设置中配置 PostgreSQL 直连或 Proxy 连接。连接设置、标签、布局与保存的查询保存在 Local Storage；凭据和 Token 未加密。非本地 Proxy 使用 HTTPS，本机开发允许 localhost HTTP。

协议草案见 [Client–Proxy 协议](docs/architecture/client-proxy-protocol.md)，安装包构建见 [macOS 打包流程](docs/operations/macos-packaging.md)。

## 许可证

本项目采用 [MIT 许可证](LICENSE)。
