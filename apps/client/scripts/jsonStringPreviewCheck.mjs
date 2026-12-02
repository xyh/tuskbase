import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const markdown = '# 深入预览\n\n这是 **Markdown** 内容。\n\n- 第一项\n- 第二项';
const htmlSource = '<h1>HTML 预览示例</h1><p>正常内容</p><script>parent.__previewPwned = true</script>'
    + '<img src="https://preview-sentinel.invalid/image.png" onerror="parent.__previewPwned=true">'
    + '<a href="https://preview-sentinel.invalid/next">禁止跳转</a>';
const row = {
    columns: ['title', 'html', 'encoded', 'payload', 'empty'],
    values: [markdown, htmlSource, '{"answer":42,"items":[1,2]}', JSON.stringify({ items: [{ body: markdown }, { body: '第二个字符串' }] }), ''],
    typeOids: [25, 25, 25, 3802, 25],
};
const componentPath = new URL('../src/renderer/page/workbench/components/resultTable/RowJsonDialog.tsx', import.meta.url).pathname;
const html = `<!doctype html><html><body><div id="root"></div><script type="module">
import React from 'react';
import { createRoot } from 'react-dom/client';
import { EditorView } from '@codemirror/view';
import { RowJsonDialog } from '/@fs${componentPath}';
import '/index.css';
const root = createRoot(document.getElementById('root'));
window.openPreview = () => root.render(React.createElement(RowJsonDialog, {
    row: ${JSON.stringify(row).replace(/</g, '\\u003c')}, onClose: () => root.render(React.createElement(RowJsonDialog, {row:null,onClose:()=>{}})),
}));
window.previewEditorState = element => {
    const view = EditorView.findFromDOM(element);
    return { text: view.state.doc.toString(), from: view.state.selection.main.from, to: view.state.selection.main.to, readOnly: view.state.readOnly };
};
window.openPreview();
</script></body></html>`;
const server = await createServer({
    server: { host: '127.0.0.1', port: 0, open: false },
    plugins: [{
        name: 'json-string-preview-test',
        configureServer(vite) {
            vite.middlewares.use('/string-preview-test', async (_request, response, next) => {
                try {
                    response.setHeader('Content-Type', 'text/html');
                    response.end(await vite.transformIndexHtml('/string-preview-test', html));
                } catch (error) { next(error); }
            });
        },
    }],
});
let browser;
try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    const reactWarnings = [];
    const externalRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error' && /React|unmount|update depth/i.test(message.text())) reactWarnings.push(message.text());
    });
    page.on('request', request => { if (request.url().includes('preview-sentinel.invalid')) externalRequests.push(request.url()); });
    await page.route('https://preview-sentinel.invalid/**', route => route.abort());
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/string-preview-test`);
    const dialog = page.getByRole('dialog');
    const panel = page.getByRole('region', { name: '字符串深入预览' });
    const source = page.locator('.cm-content[aria-label="JSON 内容"]');
    await source.waitFor();
    const originalWidth = (await dialog.boundingBox()).width;
    assert.equal(originalWidth, 840, '单栏恢复原来的宽度');

    async function checkReadOnlySelection(editor, expected) {
        await editor.locator('.cm-line').first().click({ position: { x: 2, y: 5 } });
        assert.ok(await editor.evaluate(element => element === document.activeElement), '点击只读内容后获得焦点');
        await page.locator('.cm-focused .cm-cursor').first().waitFor({ state: 'attached' });
        await page.keyboard.press('ControlOrMeta+a');
        const selected = await editor.evaluate(element => window.previewEditorState(element));
        assert.deepEqual([selected.from, selected.to], [0, expected.length], 'Command+A只全选当前编辑器的完整内容');
        assert.equal(selected.readOnly, true, '保留只读状态');
        await page.keyboard.press('ControlOrMeta+c');
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected, 'Command+C复制选中的完整原文');
        await page.keyboard.type('read-only-sentinel');
        await page.keyboard.press('Backspace');
        await page.keyboard.press('Delete');
        await page.keyboard.press('Enter');
        await page.evaluate(() => navigator.clipboard.writeText('paste-sentinel'));
        await page.keyboard.press('ControlOrMeta+v');
        await page.waitForTimeout(100);
        assert.equal((await editor.evaluate(element => window.previewEditorState(element))).text, expected, '输入、删除、回车、粘贴均不能修改内容');
        await page.keyboard.press('ControlOrMeta+a');
        await page.keyboard.press('ControlOrMeta+x');
        assert.equal((await editor.evaluate(element => window.previewEditorState(element))).text, expected, '剪切不能修改内容');
        await page.keyboard.press('ArrowRight');
        const collapsed = await editor.evaluate(element => window.previewEditorState(element));
        assert.equal(collapsed.from, collapsed.to, '方向键可以收起选区、移动光标');
    }
    const originalJson = JSON.stringify(Object.fromEntries(row.columns.map((column, index) => [column, row.values[index]])), null, 2);
    await checkReadOnlySelection(source, originalJson);

    let capturedEntry = false;
    async function inspect(value, key) {
        const raw = JSON.stringify(value);
        const line = source.locator('.cm-line').filter({ hasText: raw }).filter({ hasText: `"${key}"` }).first();
        await line.scrollIntoViewIfNeeded();
        await source.locator('..').evaluate(element => { element.scrollLeft = 0; });
        const position = await line.evaluate((element, text) => {
            const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
            while (walker.nextNode()) {
                const node = walker.currentNode;
                const index = node.textContent.indexOf(text);
                if (index < 0) continue;
                const offset = index + Math.min(2, text.length - 1);
                const range = document.createRange();
                range.setStart(node, offset);
                range.setEnd(node, offset + 1);
                const rect = range.getBoundingClientRect();
                range.setStart(node, index);
                range.setEnd(node, index + 1);
                return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, startX: range.getBoundingClientRect().x, startY: range.getBoundingClientRect().y };
            }
            return null;
        }, raw);
        assert.ok(position, '找到字符串值而非字段名');
        await page.mouse.move(0, 0);
        await page.mouse.move(position.x, position.y);
        const action = page.getByRole('button', { name: '查看', exact: true });
        await action.waitFor();
        const actionPosition = await action.boundingBox();
        const metrics = await action.evaluate(element => {
            const style = getComputedStyle(element);
            return { tag: element.tagName, font: parseFloat(style.fontSize), padding: parseFloat(style.paddingLeft), shadow: style.boxShadow,
                rem: parseFloat(getComputedStyle(document.documentElement).fontSize) };
        });
        assert.equal(metrics.tag, 'DIV', '查看标签不使用Button组件或原生button');
        assert.equal(actionPosition.height, metrics.rem * 2, '复用sm控件的h-8高度');
        assert.ok(Math.abs(metrics.font - metrics.rem * 0.9230769) < 0.1, '复用sm控件字号');
        assert.equal(metrics.padding, metrics.rem * 0.625, '复用sm控件水平内边距');
        assert.notEqual(metrics.shadow, 'none', '标签有轻微阴影');
        const overlap = actionPosition.y + actionPosition.height - position.startY;
        assert.ok(overlap >= -1 && overlap <= 5, '标签位于字符串上方，仅轻微下压');
        assert.ok(Math.abs(actionPosition.x - position.startX) < 1, '按钮锚定在字符串值起点，而非整行或View左侧');
        assert.equal(await page.locator('.json-string-view-gutter').count(), 0, '不新增独立操作列');
        assert.ok(await line.evaluate(element => parseFloat(getComputedStyle(element).paddingLeft) < 10), '不增加正文左侧缩进');
        await page.waitForTimeout(200);
        assert.deepEqual(await action.boundingBox(), actionPosition, '查看按钮出现后没有位置移动');
        assert.equal(await action.locator('svg.lucide-search').count(), 1, '使用放大镜图标');
        await page.mouse.move(actionPosition.x + actionPosition.width / 2, actionPosition.y + actionPosition.height / 2, { steps: 8 });
        assert.ok(await action.isVisible(), '从字符串移向查看按钮时保持可见');
        if (!capturedEntry) {
            capturedEntry = true;
            await mkdir(new URL('../../../.agentism/work/files/', import.meta.url), { recursive: true });
            await page.screenshot({ path: new URL('../../../.agentism/work/files/json-string-view-entry.png', import.meta.url).pathname });
        }
        if (key === 'empty') {
            await action.focus();
            await page.keyboard.press('Space');
        } else {
            await action.click();
        }
        await panel.waitFor();
    }
    async function format(name) {
        const formats = panel.getByRole('group', { name: '预览格式' });
        await formats.getByRole('button', { name, exact: true }).click();
        assert.equal(await formats.getByRole('button', { pressed: true }).count(), 1, '格式切换保持单选');
        assert.equal(await formats.getByRole('button', { name, exact: true }).getAttribute('aria-pressed'), 'true', '当前格式高亮');
    }

    await source.locator('.cm-line').first().hover();
    await page.waitForTimeout(200);
    assert.equal(await page.getByRole('button', { name: '查看', exact: true }).count(), 0, '对象结构行不显示字符串查看按钮');
    await inspect(markdown, 'title');
    assert.ok((await dialog.boundingBox()).width > originalWidth, '深入预览时才加宽');
    assert.ok(!(await panel.innerText()).includes('$.title'), '不展示JSON路径');
    assert.ok(!(await panel.innerText()).includes('仅用于本次查看'), '不展示格式选择旁的说明小字');
    const header = panel.locator(':scope > div').first();
    const formats = header.getByRole('group', { name: '预览格式' });
    assert.deepEqual(await formats.getByRole('button').allTextContents(), ['文本', 'Markdown', 'HTML', 'JSON'], '四种格式直接横排展示');
    assert.equal(await header.getByRole('combobox').count(), 0, '不再使用格式下拉框');
    assert.equal(await formats.getByRole('button', { name: '文本', exact: true }).getAttribute('aria-pressed'), 'true', '默认选中文本');
    const formatBox = await formats.boundingBox();
    const copyBox = await header.getByRole('button', { name: '复制字符串原文' }).boundingBox();
    const collapseBox = await header.getByRole('button', { name: '收起预览' }).boundingBox();
    assert.ok(Math.abs(formatBox.y + formatBox.height / 2 - copyBox.y - copyBox.height / 2) < 1, '格式选择与复制在同一行');
    assert.ok(Math.abs(collapseBox.y + collapseBox.height / 2 - copyBox.y - copyBox.height / 2) < 1, '收起与复制在同一行');
    assert.equal(await header.locator('svg.lucide-arrow-right-to-line').count(), 1, '使用Lucide收起侧栏图标');
    assert.equal(await header.locator('svg.lucide-x').count(), 0, '不使用与外层弹窗重复的关闭图标');
    assert.equal((await panel.locator('.cm-content').evaluate(element => window.previewEditorState(element))).text, markdown);
    const primarySelection = await source.evaluate(element => window.previewEditorState(element));
    await checkReadOnlySelection(panel.locator('.cm-content[aria-label="字符串文本预览"]'), markdown);
    assert.deepEqual(await source.evaluate(element => window.previewEditorState(element)), primarySelection, '右侧全选不影响左侧JSON');
    assert.ok(await source.locator('.bg-blue-100').count() > 0, '左侧高亮目标字符串');
    const separator = page.getByRole('separator', { name: '调整 JSON 与深入预览的宽度' });
    await separator.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await separator.getAttribute('aria-valuenow'), '55', '分隔线支持键盘调整');
    const separatorBox = await separator.boundingBox();
    const dialogBox = await dialog.boundingBox();
    assert.ok(Math.abs(separatorBox.y + separatorBox.height - dialogBox.y - dialogBox.height) <= 2, '分隔线延伸至弹窗底边');
    await page.mouse.move(separatorBox.x, separatorBox.y + 100);
    await page.mouse.down();
    await page.mouse.move(separatorBox.x - 45, separatorBox.y + 100);
    await page.mouse.up();
    assert.ok(Number(await separator.getAttribute('aria-valuenow')) < 55, '分隔线支持拖动');
    await format('Markdown');
    await panel.getByRole('heading', { name: '深入预览' }).waitFor();
    assert.equal(await panel.locator('strong').innerText(), 'Markdown');
    const renderedMarkdown = panel.getByRole('textbox', { name: 'Markdown 渲染预览' });
    const renderedHtml = await renderedMarkdown.innerHTML();
    await renderedMarkdown.getByRole('heading', { name: '深入预览' }).click();
    assert.ok(await renderedMarkdown.evaluate(element => document.activeElement === element && window.getSelection().isCollapsed), '渲染后的Markdown可点击定位光标');
    await page.keyboard.press('ControlOrMeta+a');
    const renderedSelection = await renderedMarkdown.evaluate(element => {
        const selection = window.getSelection();
        return { text: selection.toString(), within: element.contains(selection.anchorNode) && element.contains(selection.focusNode) };
    });
    assert.ok(renderedSelection.within, '渲染Markdown全选仅限当前内容区');
    assert.ok(renderedSelection.text.includes('深入预览') && renderedSelection.text.includes('第二项'), '渲染内容完整选中');
    assert.ok(!renderedSelection.text.includes('**Markdown**'), '渲染选择不包含Markdown源码符号');
    await page.keyboard.press('ControlOrMeta+c');
    assert.equal((await page.evaluate(() => navigator.clipboard.readText())).trim(), renderedSelection.text.trim(), '复制渲染后选中的文本');
    await page.keyboard.type('rendered-read-only-sentinel');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ControlOrMeta+b');
    await page.evaluate(() => navigator.clipboard.writeText('paste-sentinel'));
    await page.keyboard.press('ControlOrMeta+v');
    await page.keyboard.press('ControlOrMeta+x');
    assert.equal(await renderedMarkdown.innerHTML(), renderedHtml, '渲染Markdown禁止输入、删除、格式修改、粘贴和剪切');
    const sourceToggle = panel.getByRole('button', { name: '查看源码' });
    const sourceToggleBox = await sourceToggle.boundingBox();
    const markdownCopyBox = await panel.getByRole('button', { name: '复制字符串原文' }).boundingBox();
    assert.ok(sourceToggleBox.x + sourceToggleBox.width <= markdownCopyBox.x, '源码切换位于复制左侧');
    await sourceToggle.click();
    await checkReadOnlySelection(panel.locator('.cm-content[aria-label="Markdown 源码"]'), markdown);
    assert.equal(await renderedMarkdown.count(), 0, '源码模式不显示渲染内容');
    await panel.getByRole('button', { name: '查看渲染' }).click();
    await renderedMarkdown.waitFor();
    assert.equal(await panel.locator('strong').innerText(), 'Markdown', '可以切回Markdown渲染');
    await panel.getByRole('button', { name: '复制字符串原文' }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), markdown, '右侧复制的是解码后的完整字符串');
    await format('JSON');
    assert.ok((await panel.innerText()).includes('内容不是有效的 JSON'), '无效JSON保留原文并提示');

    await inspect(row.values[2], 'encoded');
    await format('JSON');
    assert.deepEqual(JSON.parse(await panel.locator('.cm-content').innerText()), { answer: 42, items: [1, 2] }, '普通文本字段也可按JSON查看');
    await checkReadOnlySelection(panel.locator('.cm-content[aria-label="字符串 JSON 预览"]'), JSON.stringify({ answer: 42, items: [1, 2] }, null, 2));
    await inspect(htmlSource, 'html');
    await format('HTML');
    const frame = panel.frameLocator('iframe');
    await frame.getByRole('heading', { name: 'HTML 预览示例' }).waitFor();
    assert.equal(await panel.locator('iframe').getAttribute('sandbox'), '');
    assert.equal(await frame.locator('script').count(), 0, 'HTML脚本被清除');
    assert.equal(await frame.locator('a').getAttribute('href'), null, 'HTML链接不能导航');
    assert.equal(await page.evaluate(() => window.__previewPwned), undefined);
    assert.deepEqual(externalRequests, [], 'HTML外部图片未发起网络请求');
    await panel.getByRole('button', { name: '查看源码' }).click();
    assert.equal(await panel.locator('iframe').count(), 0, 'HTML源码模式不创建渲染iframe');
    await checkReadOnlySelection(panel.locator('.cm-content[aria-label="HTML 源码"]'), htmlSource);
    await format('HTML');
    assert.equal(await panel.locator('.cm-content[aria-label="HTML 源码"]').count(), 1, '再次点击当前格式不重置源码模式');
    await panel.getByRole('button', { name: '查看渲染' }).click();
    await frame.getByRole('heading', { name: 'HTML 预览示例' }).waitFor();
    assert.equal(await frame.locator('script').count(), 0, '切回HTML渲染仍保持安全隔离');
    await format('文本');
    assert.equal(await panel.getByRole('button', { name: '查看源码' }).count(), 0, '文本模式不显示源码切换');
    assert.ok((await panel.innerText()).includes(htmlSource), '可随时查看原文');

    await dialog.getByRole('button', { name: '解析 JSON 字段' }).click();
    await panel.waitFor({ state: 'hidden' });
    await inspect(markdown, 'body');
    assert.equal((await panel.locator('.cm-content').evaluate(element => window.previewEditorState(element))).text, markdown, '嵌套对象与数组字符串正确预览');
    assert.ok((await source.locator('.cm-line').filter({ has: page.locator('.bg-blue-100') }).innerText()).includes('"body"'), '高亮对应的嵌套字符串');
    await format('Markdown');
    await panel.getByRole('heading', { name: '深入预览' }).waitFor();
    await mkdir(new URL('../../../.agentism/work/files/', import.meta.url), { recursive: true });
    await source.locator('..').evaluate(element => { element.scrollLeft = 0; });
    await page.screenshot({ path: new URL('../../../.agentism/work/files/json-string-preview.png', import.meta.url).pathname });
    await panel.getByRole('button', { name: '收起预览' }).click();
    assert.equal((await dialog.boundingBox()).width, originalWidth, '关闭深入预览后恢复单栏宽度');
    assert.equal(await source.locator('.bg-blue-100').count(), 0, '关闭时清除目标高亮');

    await inspect('', 'empty');
    assert.ok((await panel.innerText()).includes('（空字符串）'), '空字符串也可查看');
    await dialog.getByRole('button', { name: '关闭 JSON' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.evaluate(() => window.openPreview());
    await dialog.waitFor();
    assert.equal(await panel.count(), 0, '再次打开不保留旧目标');
    await page.setViewportSize({ width: 600, height: 700 });
    await inspect(markdown, 'title');
    const primaryBox = await page.locator('#json-source-panel').boundingBox();
    const secondaryBox = await panel.boundingBox();
    assert.ok(secondaryBox.y >= primaryBox.y + primaryBox.height - 1, '小屏幕自动上下分栏');
    assert.deepEqual(errors, [], '无页面运行错误');
    assert.deepEqual(reactWarnings, [], '无React生命周期警告');
    console.log('字符串深入预览验证通过：悬停入口、只读光标与全选复制、禁止编辑、两侧独立选择、渲染Markdown只读选择、Markdown/HTML源码切换、分隔线到底、单行工具栏、Lucide收起图标、嵌套字符串定位、文本/Markdown/HTML/JSON、原文复制、安全隔离、分栏拖动、关闭复位和小屏布局');
} finally {
    await browser?.close();
    await server.close();
}
