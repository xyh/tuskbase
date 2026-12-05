# docs 文档导航

本目录按文档的适用范围和层级组织，而不是把所有文档平铺在一个目录下。

判断一份文档放在哪里的标准是它回答什么问题：

- 回答“代码该怎么写、怎么组织”，且换一个项目仍然成立的是团队规范，放在`standards/`。
- 回答“产品是什么、当前阶段做什么、用户怎么用”的是产品设计，放在`product/`。
- 回答“系统由哪些应用组成、数据归谁、怎么部署”的是系统架构，放在`architecture/`。
- 回答“一个内聚模块内部怎么工作”的是模块设计，放在`designs/`。
- 回答“项目怎么启动、构建、验证、发布”的是运维流程，放在`operations/`。
- 曾经讨论过、有参考价值但不再是当前依据的探索材料，放在`archive/`。

## standards

团队通用规范，与具体业务无关，换项目仍可使用。

- [`general-code-style.md`](standards/general-code-style.md)：跨语言的代码块与注释、主流程与辅助函数、函数顺序、快速返回、大块条件分支和返回语句约定。
- [`typescript-general-code-style.md`](standards/typescript-general-code-style.md)：TypeScript命名、文件与目录、导入、类型、格式、错误字符串和结果处理约定。
- [`typescript-backend-code-style.md`](standards/typescript-backend-code-style.md)：TypeScript后端业务代码与Endpoint代码约定。
- [`typescript-backend-structure.md`](standards/typescript-backend-structure.md)：TypeScript后端分层、模块边界与依赖方向约定。
- [`typescript-frontend-code-style.md`](standards/typescript-frontend-code-style.md)：TypeScript前端命名、组件文件、JSX、Button、字重、Tailwind尺寸、className组合、样式覆盖和API包写法。
- [`typescript-frontend-structure.md`](standards/typescript-frontend-structure.md)：TypeScript前端分层、依赖方向和组件包边界。

## architecture

- [`client-proxy-protocol.md`](architecture/client-proxy-protocol.md)：Client 与 Proxy 的通用通信协议草案。

## operations

- [`development.md`](operations/development.md)：本地运行、配置、分应用构建和测试。
- [`macos-packaging.md`](operations/macos-packaging.md)：本地构建 macOS 双架构安装包。
- [`macos-icon-workflow.md`](operations/macos-icon-workflow.md)：macOS 应用图标制作与验收流程。
