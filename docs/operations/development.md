# 开发与验证

## 一、依赖与入口

前后端分别在`apps/server`、`apps/web`运行`npm install --include=dev`，各自提交package与lockfile。根目录不维护npm包。启动入口为`scripts/server.sh`、`scripts/web.sh`，脚本从自身位置定位应用，不依赖调用时所在目录。

后端通过`#server/*`映射源码与编译产物，开发和测试启用`development`条件，生产解析到`dist`。前端使用`@/*`源码别名，Vite以`src/entry`为入口；Tailwind显式扫描`src`，避免入口下移后遗漏页面样式。

## 二、配置

数据库连接配置放在`apps/server/.env`，支持`DATABASE_URL`或`DATABASE_CONNECTIONS`数组，后者优先。每个数据库配置独立连接，暂不自动发现同一服务器的其他数据库。

前端通过`XCONF_PATH`读取`config/dev.cjs`或`config/prd.cjs`。这些值可以进入浏览器产物，禁止放数据库密码或其他密钥。前端开发端口31013，代理到后端31012；无认证版本只监听127.0.0.1。

## 三、数据库集成测试

`apps/server`中的`npm test`默认执行编译器测试，未设置`TUSKBASE_TEST_DATABASE_URL`时跳过数据库测试，不使用业务连接兜底。测试会创建并清空`public.tuskbase_test_rows`，必须使用专用临时库。

```sh
docker run --detach --rm --name tuskbase-test-db \
  -e POSTGRES_PASSWORD=tuskbase-test-only \
  -p 127.0.0.1:31492:5432 postgres:15-alpine
# 等待数据库就绪后，在apps/server执行
TUSKBASE_TEST_DATABASE_URL=postgresql://postgres:tuskbase-test-only@127.0.0.1:31492/postgres npm test
```

## 四、浏览器验证

需要本机Chrome。先通过数据库测试创建数据，再让后端使用临时库连接启动，并启动前端。在`apps/web`运行`npm run test:browser`，验证库表、结构、分页、Builder条件、Raw SQL转换和保存操作。

测试后停止测试服务，并执行`docker stop tuskbase-test-db`清理临时库。不要把临时连接写入长期使用的`.env`。

## 五、规范与本次调整边界

通用规范以`docs/standards/`原文为准。目录与构建调整不等于已逐条改写所有历史代码风格。此次保留原有API路径、HTTP状态与响应格式，避免在项目结构调整中同时更改接口契约；这些现有行为与通用Endpoint响应规范存在差异，尚未统一。

前后端不跨应用导入源码类型。Builder预览编译与服务端执行校验各自维护，前端预览不作为服务端可信输入。后端依然重新解析条件、校验字段并参数化执行。

前端原样使用参考项目的`eslint.config.js`，通过ESLint、@stylistic及导入排序插件检查和修复格式，不再使用Prettier。后端沿用参考项目的TypeScript构建方式，不额外引入格式工具。SWC和Vitest尚未对齐；完整代码风格校准与工具链版本统一仍需按实际范围处理。

## 六、工具版本兼容

前端使用ESLint和Stylistic，执行`npm run lint`检查、`npm run lint:fix`自动修复。规则沿用参考项目的4空格、单引号、分号、多行尾逗号和180字符行宽，保留React Hooks与导入检查，不通过关闭规则换取通过。

截至2026-11-30，npm中TypeScript最新正式版为7.0.2，但typescript-eslint稳定版8.74.0及其测试版的支持范围仍为`>=4.8.4 <6.1.0`。因此前端使用该范围内最新正式版6.0.3，后端不依赖该解析器，保留7.0.2。ESLint使用现有React插件支持的最新9.x；不忽略peer依赖冲突，也不因参考项目使用旧版就固定在旧版。
