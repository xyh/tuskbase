# 开发与验证

## 一、Client

在项目根目录运行 `./scripts/client.sh`，会同时启动 Renderer 开发服务并打开 Electron。首次运行前在 `apps/client` 执行 `npm install`。单独运行 Renderer 可用 `npm run start:renderer`；构建与类型检查分别使用 `npm run build` 和 `npm run typecheck`。

## 二、Proxy

Proxy 是同级独立项目 `tuskproxy`，配置和测试方法见其 README。生产环境不得直接使用本机开发的静态 Token 配置。
