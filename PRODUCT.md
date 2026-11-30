# tuskbase

## Register

product

## 使用者与目标

内部研发团队通过库表浏览、可视化查询与 Raw SQL 理解 PostgreSQL 数据，不针对具体业务开发管理页面。

## 产品边界

独立的本地 Web 工作台，未来可从 Tower 跳转。第一版不包含用户体系、权限配置、数据修改和 migration。Builder 保存结构化条件，Raw SQL 保存文本，不反向解析任意 SQL。

## 设计方向

参考 Agentism 的紧凑桌面工具布局、浅灰分层和克制蓝色强调。左侧库表，中间数据，右侧查询；交互遵循键盘与焦点可见要求。
