# tuskbase

PostgreSQL 工作台 Client，通过 HTTP 协议连接独立的 tuskproxy 或兼容 Proxy。项目结构预留 `apps/`，当前只有 Electron Client，未来可按需增加 Server。

## 运行

先启动并配置 Proxy。然后在 `apps/client` 执行：

```sh
npm install
npm run start
```

首次打开时在左侧填写 Proxy 地址和 Token。连接设置、标签、布局与保存的查询保存在 Local Storage；Token 未加密。线上 Proxy 使用 HTTPS，本机开发允许 localhost HTTP。

协议草案见 [Client–Proxy 协议](docs/architecture/client-proxy-protocol.md)。
