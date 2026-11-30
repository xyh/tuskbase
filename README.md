# tuskbase

独立的PostgreSQL查询工作台。项目组织方式沿用同级`agentgrid-admin`，前后端分别安装依赖、运行和构建，不使用根目录统一package或共享源码类型。

## 一、文档入口

先读[文档导航](docs/README.md)。`docs/standards/`六份代码风格和结构规范原样复制自`../agentgrid-admin/docs/standards/`，本项目不另写一套替代规范。

## 二、目录

```text
apps/
  web/
    config/                 # dev.cjs、prd.cjs
    src/
      entry/                # HTML、React挂载入口、Tailwind入口
      page/global/app/      # 顶层App
      page/workbench/       # 工作台页面及页面内service
      components/base/      # 按组件分包的Base UI封装
      api/                  # HTTP传输
      types/                # 前端独立类型
    package.json
    package-lock.json
    tsconfig.json
    vite.config.ts
  server/
    src/
      cmd/api/              # Express启动、组装、endpoints
      service/              # 查询编译与数据库元数据能力
      infrastructure/       # PostgreSQL连接和只读事务
      model/                # 后端数据结构
    tests/
    package.json
    package-lock.json
    tsconfig.json
    tsconfig.build.json
scripts/
  server.sh
  web.sh
docs/
  standards/
  operations/
```

## 三、本地启动

需要Node.js22.19或更新版本。分别在`apps/server`、`apps/web`执行`npm install --include=dev`。将`apps/server/.env.example`复制为同目录`.env`，填写数据库连接。

在根目录的两个终端分别运行：

```sh
sh scripts/server.sh
sh scripts/web.sh
```

前端地址为http://127.0.0.1:31013，API地址为http://127.0.0.1:31012。只有后端读取数据库凭据，前端的`config/*.cjs`只用于公开构建配置。

组件展示页为http://127.0.0.1:31013/ui，沿用Agentism的左侧导航与网格示例布局，展示Button、Input、Select、Field，复用实际基础组件且不请求数据库。各组件使用独立子路由，例如`/ui/select`。生产环境由独立Web服务提供页面，并配置SPA路由回退，确保入口和子页面支持直接访问与刷新。

## 四、构建与测试

在`apps/web`执行`npm run build`，产物为`apps/web/dist`。在`apps/server`执行`npm run build`，产物为`apps/server/dist`，执行`npm start`启动。前端与后端分别部署；Web服务负责提供前端产物，并将同源`/api`请求转发至后端。

后端在`apps/server`执行`npm run typecheck`与`npm test`；前端在`apps/web`执行`npm run typecheck`。前端通过`npm run lint`检查代码与格式，通过`npm run lint:fix`自动修复。前端构建后，可在`apps/web`执行`npm run test:ui`验证独立组件页；测试临时监听随机本机端口，结束后关闭，不需要数据库，不生成截图。真实数据库和浏览器测试见[开发与验证](docs/operations/development.md)。

## 五、当前范围

支持库表浏览、字段结构、数据分页、Builder筛选排序、只读SQL预览、独立Raw SQL和浏览器本地查询保存。Builder保存结构化条件，Raw SQL保存文本，只提供Builder到Raw SQL的单向转换。

当前没有用户体系，服务监听所有网络接口，部署时应通过网络隔离限制访问。查询通过只读事务执行，最多返回500行，语句超时15秒。Raw SQL只支持可被游标读取的单条查询，不支持写入、管理命令、EXPLAIN或migration。只读事务不是任意SQL沙箱，开发连接仍应使用只读账号。

