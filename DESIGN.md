# tuskbase 界面约定

## 一、视觉体系

参考本机 Agentism 的 themeTokens.css 和 Button 封装。默认正文使用根字号（text-base = 1rem），搭配浅灰侧栏、白色数据区、蓝色主操作和细边框。避免营销式装饰。

## 二、组件与样式

Tailwind CSS 控制样式，CSS 仅声明 Tailwind 入口、主题与基础 token。唯一交互组件库为 @base-ui/react，统一封装于 apps/web/src/components/base，业务不直接引用库组件。

图标优先使用 [Phosphor Icons](https://phosphoricons.com/)（React 使用 @phosphor-icons/react），缺少合适图标时使用 Lucide 补充；项目品牌 Logo 保持独立。

## 三、布局

桌面三栏。窄屏允许查询区域换行，数据表格单独滚动。加载、空数据、未配置连接和查询失败均有明确反馈。
