import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// 编辑器内有悬浮操作控件，断言正文时排除控件文本
async function editorText(editor) {
    return editor.evaluate(element => Array.from(element.querySelectorAll('.cm-line'), line => {
        const content = line.cloneNode(true);
        content.querySelectorAll('.json-string-view-anchor').forEach(control => control.remove());
        return content.textContent;
    }).join('\n'));
}

const result = {
    columns: ['文本', '空值', '对象', '数字', '空字符串', '布尔值'],
    rows: [['中文内容 ' + 'long value '.repeat(80), null, { hello: '世界' }, 0, '', false]],
    elapsedMs: 1,
    truncated: false,
};
const componentPath = new URL('../src/renderer/page/workbench/components/resultTable/ResultTable.tsx', import.meta.url).pathname;
const html = `<!doctype html><html><head></head><body>
<div id="test-root" style="display:flex;flex-direction:column;height:400px"></div>
<div id="select-test" style="width:160px;margin-top:20px"></div>
<script type="module">
import React from 'react';
import { createRoot } from 'react-dom/client';
import { ResultTable } from '/@fs${componentPath}';
import { Select } from '/@fs${new URL('../src/renderer/components/base/select/Select.tsx', import.meta.url).pathname}';
import '/index.css';
const root = createRoot(document.getElementById('test-root'));
window.renderResult = result => root.render(React.createElement(ResultTable, { result, offset: 0 }));
window.renderResult(${JSON.stringify(result)});
createRoot(document.getElementById('select-test')).render(React.createElement(Select, {
    options: [{ value: 'one', label: '样式对照项' }], value: 'one', 'aria-label': '样式对照选择', onValueChange: () => {},
}));
</script></body></html>`;

// 临时测试页面复用真实表格和样式，不读取用户数据、不连接数据库
const server = await createServer({
    server: { host: '127.0.0.1', port: 0, open: false },
    plugins: [{
        name: 'result-table-copy-test',
        configureServer(vite) {
            vite.middlewares.use('/cell-copy-test', async (_request, response, next) => {
                try {
                    const output = await vite.transformIndexHtml('/cell-copy-test', html);
                    response.setHeader('Content-Type', 'text/html');
                    response.end(output);
                } catch (error) { next(error); }
            });
        },
    }],
});
let browser;
try {
    await server.listen();
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1100, height: 700 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin + '/cell-copy-test');
    const cells = page.locator('tbody td');
    await cells.nth(1).getByRole('button').waitFor({ state: 'attached' });
    const button = cells.nth(1).getByRole('button');
    assert.equal(await button.evaluate(element => getComputedStyle(element).opacity), '0', '默认隐藏');
    const shape = await button.evaluate(element => {
        const style = getComputedStyle(element);
        const icon = element.querySelector('svg');
        return {
            width: element.getBoundingClientRect().width,
            height: element.getBoundingClientRect().height,
            radius: parseFloat(style.borderTopLeftRadius),
            iconSize: icon.getBoundingClientRect().width,
            cellFontSize: parseFloat(getComputedStyle(element.closest('td')).fontSize),
        };
    });
    assert.equal(shape.width, shape.height, '按钮为正方形');
    assert.ok(shape.radius > 0 && shape.radius < shape.width / 2, '圆角不能形成圆形');
    assert.ok(Math.abs(shape.iconSize - shape.cellFontSize) < 0.1, '图标与单元格文字同字号');
    const before = await cells.nth(1).boundingBox();
    await cells.nth(1).hover();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('tbody td:nth-child(2) button')).opacity === '1');
    assert.deepEqual(await cells.nth(1).boundingBox(), before, '悬停不改变单元格尺寸');
    assert.equal(await cells.nth(2).getByRole('button').evaluate(element => getComputedStyle(element).opacity), '0', '不显示相邻单元格按钮');

    for (let index = 0; index < result.rows[0].length; index++) {
        const value = result.rows[0][index];
        const expected = value === null ? 'NULL' : typeof value === 'object' ? JSON.stringify(value) : String(value);
        const cell = cells.nth(index + 1);
        await cell.hover();
        await cell.getByRole('button').click();
        await cell.getByRole('button', { name: '已复制', exact: true }).waitFor();
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), expected, '复制完整原值');
        assert.equal(await cell.locator('svg').count(), 1);
    }
    await page.getByRole('button', { name: '已复制', exact: true }).last().waitFor({ state: 'hidden', timeout: 4000 });
    await page.mouse.move(1090, 650);
    await button.focus();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('tbody td:nth-child(2) button')).opacity === '1');
    await page.keyboard.press('Enter');
    await cells.nth(1).getByRole('button', { name: '已复制', exact: true }).waitFor();

    // 剪贴板失败不能显示成功；恢复后同一按钮可重试
    await page.evaluate(() => {
        window.originalWriteText = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = async () => { throw new Error('denied'); };
    });
    await cells.nth(2).hover();
    await cells.nth(2).getByRole('button').click();
    await cells.nth(2).getByRole('button', { name: '复制失败，点击重试' }).waitFor();
    await page.evaluate(() => { navigator.clipboard.writeText = window.originalWriteText; });
    await cells.nth(2).getByRole('button').click();
    await cells.nth(2).getByRole('button', { name: '已复制', exact: true }).waitFor();

    await cells.nth(1).click({ button: 'right' });
    const longCopyItem = page.getByRole('menuitem', { name: /^复制单元格内容/ });
    assert.ok(await longCopyItem.locator('span').last().evaluate(element => element.scrollWidth > element.clientWidth), '长预览单行截断');
    await longCopyItem.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), result.rows[0][0], '右键复制长文本不截断');

    await cells.nth(3).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '查看整行 JSON' }).click();
    await page.getByRole('dialog').waitFor();
    await page.getByRole('button', { name: '关闭 JSON' }).click();
    await page.evaluate(next => window.renderResult(next), { ...result, rows: [['新的结果', null, {}, 1, '', true]] });
    await cells.nth(1).getByRole('button', { name: '复制单元格', exact: true }).waitFor({ state: 'attached' });
    const jsonResult = {
        ...result,
        columns: ['文本', 'JSONB 对象', 'JSON 对象', 'SQL 空值', 'JSON 空值', 'JSON 数组', '普通文本', '空字符串', '图片字符串', '内嵌图片对象', '嵌套JSON字符串'],
        columnTypeOids: [25, 3802, 114, 3802, 3802, 3802, 25, 25, 3802, 3802, 3802],
        rows: [[
            '目标\n第二行', '{"name":"张三","roles":["admin"]}', { a: 1 }, null, 'null', '[1,2,3]', 'null', '',
            JSON.stringify('data:image/png;base64,aGVsbG8='), JSON.stringify({ image: 'data:image/png;base64,aGVsbG8=' }), JSON.stringify('{"nested":true}'),
        ]],
    };
    await page.evaluate(next => window.renderResult(next), jsonResult);
    await cells.nth(1).filter({ hasText: '目标' }).waitFor();
    const normalBackground = await cells.nth(1).evaluate(element => getComputedStyle(element).backgroundColor);
    await cells.nth(1).click({ button: 'right' });
    const copyItem = page.getByRole('menuitem', { name: /^复制单元格内容/ });
    assert.ok((await copyItem.innerText()).includes('"目标↵第二行"'), '文本预览包含引号并显式表示换行');
    assert.equal(await page.getByRole('menuitem', { name: '查看单元格 JSON' }).count(), 0, '普通文本不推测JSON类型');
    assert.ok(await cells.nth(1).evaluate(element => element.hasAttribute('data-popup-open')), '菜单定位到当前格');
    assert.notEqual(await cells.nth(1).evaluate(element => getComputedStyle(element).backgroundColor), normalBackground, '菜单打开时高亮目标');
    const popupMetrics = element => {
        const style = getComputedStyle(element);
        return {
            radius: style.borderRadius, padding: style.padding, background: style.backgroundColor,
            shadow: style.boxShadow, border: style.borderWidth, color: style.color,
        };
    };
    const itemMetrics = element => {
        const style = getComputedStyle(element);
        return { radius: style.borderRadius, padding: style.padding, height: style.height, font: style.fontSize };
    };
    const menuMetrics = await page.getByRole('menu').evaluate(popupMetrics);
    const menuItemMetrics = await copyItem.evaluate(itemMetrics);
    await copyItem.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '目标\n第二行', '右键复制不改变原文换行');
    await page.waitForFunction(() => !document.querySelector('tbody td[data-popup-open]'));
    await page.getByRole('combobox', { name: '样式对照选择' }).click();
    const option = page.getByRole('option');
    await option.waitFor();
    assert.deepEqual(await option.evaluate(itemMetrics), menuItemMetrics, '右键菜单与Select菜单项规格一致');
    assert.deepEqual(await page.locator('[data-select-popup][data-open]').evaluate(popupMetrics), menuMetrics, '右键菜单与Select浮层规格一致');
    await page.keyboard.press('Escape');

    await cells.nth(2).click({ button: 'right' });
    assert.ok((await copyItem.innerText()).includes('{"name":"张三"'), 'JSON预览不增加外层引号');
    await page.getByRole('menu').evaluate(async element => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await Promise.all(element.getAnimations().map(animation => animation.finished));
    });
    await mkdir(new URL('../../../.agentism/work/files/', import.meta.url), { recursive: true });
    await page.screenshot({ path: new URL('../../../.agentism/work/files/cell-context-menu.png', import.meta.url).pathname });
    await page.getByRole('menuitem', { name: '查看单元格 JSON' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    assert.equal(await dialog.getByText('JSONB 对象', { exact: true }).count(), 0, '移除标题下方的字段名');
    assert.equal(await dialog.getByRole('button', { name: '解析 JSON 字段' }).count(), 0, '单元格JSON直接解析');
    assert.deepEqual(JSON.parse(await editorText(dialog.locator('.cm-content'))), { name: '张三', roles: ['admin'] });
    await dialog.getByRole('button', { name: '复制 JSON', exact: true }).click();
    await dialog.getByRole('button', { name: '已复制', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), JSON.stringify({ name: '张三', roles: ['admin'] }, null, 2), '复制单元格当前格式化JSON');
    await dialog.getByRole('button', { name: '复制 JSON', exact: true }).waitFor({ timeout: 4000 });
    await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error('denied'); }; });
    await dialog.getByRole('button', { name: '复制 JSON', exact: true }).click();
    await dialog.getByRole('button', { name: '复制失败，点击重试' }).waitFor();
    await page.evaluate(() => { navigator.clipboard.writeText = window.originalWriteText; });
    await dialog.getByRole('button', { name: '复制失败，点击重试' }).click();
    await dialog.getByRole('button', { name: '已复制', exact: true }).waitFor();
    await page.getByRole('button', { name: '关闭 JSON' }).click();

    for (const [index, expected] of [
        [3, { a: 1 }], [5, null], [6, [1, 2, 3]],
        [9, 'data:image/png;base64,aGVsbG8='], [10, { image: 'data:image/png;base64,aGVsbG8=' }], [11, '{"nested":true}'],
    ]) {
        await cells.nth(index).click({ button: 'right' });
        await page.getByRole('menuitem', { name: '查看单元格 JSON' }).click();
        await dialog.waitFor();
        assert.deepEqual(JSON.parse(await editorText(dialog.locator('.cm-content'))), expected, 'JSON对象、null和数组独立查看');
        await page.getByRole('button', { name: '关闭 JSON' }).click();
    }
    for (const [index, preview] of [[4, 'NULL'], [7, '"null"'], [8, '""']]) {
        await cells.nth(index).click({ button: 'right' });
        assert.ok((await copyItem.innerText()).includes(preview), '区分SQL空值、普通文本与空字符串');
        assert.equal(await page.getByRole('menuitem', { name: '查看单元格 JSON' }).count(), 0);
        await page.keyboard.press('Escape');
    }
    await cells.nth(0).click({ button: 'right' });
    assert.equal(await page.getByRole('menuitem', { name: /^复制单元格内容/ }).count(), 0, '行号不提供单元格复制');
    await page.getByRole('menuitem', { name: '查看整行 JSON' }).click();
    await dialog.waitFor();
    const rowContent = JSON.parse(await editorText(dialog.locator('.cm-content')));
    assert.equal(Object.keys(rowContent).length, jsonResult.columns.length, '整行JSON包含全部字段');
    await dialog.getByRole('button', { name: '复制 JSON', exact: true }).click();
    const rawText = JSON.stringify(rowContent, null, 2);
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), rawText, '解析关闭时复制字符串形式');
    assert.equal(typeof rowContent['JSONB 对象'], 'string');
    await dialog.getByRole('button', { name: '解析 JSON 字段' }).click();
    const parsedContent = JSON.parse(await editorText(dialog.locator('.cm-content')));
    assert.deepEqual(parsedContent['JSONB 对象'], { name: '张三', roles: ['admin'] });
    const parsedText = JSON.stringify(parsedContent, null, 2);
    await dialog.getByRole('button', { name: '复制 JSON', exact: true }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), parsedText, '解析开启时复制解析后的结构');
    await dialog.getByRole('button', { name: '自动换行' }).click();
    await dialog.evaluate(element => { element.style.height = '260px'; });
    await page.waitForFunction(() => {
        const scroller = document.querySelector('[role="dialog"] .cm-scroller');
        return scroller && scroller.scrollHeight > scroller.clientHeight;
    });
    const copyButton = dialog.getByRole('button', { name: /^(复制 JSON|已复制)$/ });
    const copyButtonPosition = await copyButton.boundingBox();
    const headerButtonPosition = await dialog.getByRole('button', { name: '自动换行' }).boundingBox();
    assert.equal(copyButtonPosition.width, headerButtonPosition.width, '复制按钮与Header按钮同尺寸');
    assert.equal(copyButtonPosition.height, headerButtonPosition.height);
    assert.ok(await copyButton.evaluate(element => !!element.closest('.cm-scroller')), '复制按钮悬浮在编辑器滚动层内');
    const editorPosition = await dialog.locator('.cm-editor').boundingBox();
    const titlePosition = await dialog.getByRole('heading').boundingBox();
    assert.ok(editorPosition.y - titlePosition.y < 40, '内容顶部没有独占一行的复制工具栏');
    for (const name of ['解析 JSON 字段', '自动换行']) {
        await dialog.getByRole('button', { name }).evaluate(element => Promise.all(element.getAnimations().map(animation => animation.finished)));
        assert.equal(await dialog.getByRole('button', { name }).evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(233, 233, 233)', 'Header激活态使用灰色');
    }
    const scrollDistance = await dialog.locator('.cm-scroller').evaluate(element => {
        element.scrollTop = 48;
        return element.scrollTop;
    });
    assert.ok(scrollDistance > 0, '测试内容确实发生滚动');
    const scrolledPosition = await copyButton.boundingBox();
    assert.ok(Math.abs(scrolledPosition.y - copyButtonPosition.y + scrollDistance) < 1, '复制按钮随JSON内容滚动');
    await dialog.locator('.cm-scroller').evaluate(element => { element.scrollTop = 0; });
    await copyButton.click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), parsedText, '视觉换行不改变复制内容');
    await dialog.locator('.cm-scroller').evaluate(element => { element.scrollTop = 0; });
    await dialog.locator('.cm-foldGutter .cm-gutterElement span:visible').first().click();
    await dialog.locator('.cm-foldPlaceholder').first().waitFor();
    await dialog.getByRole('button', { name: '已复制', exact: true }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), parsedText, '折叠后仍复制完整JSON');
    await dialog.evaluate(element => { element.style.height = ''; });
    await page.screenshot({ path: new URL('../../../.agentism/work/files/json-preview-copy.png', import.meta.url).pathname });
    await dialog.getByRole('button', { name: '解析 JSON 字段' }).click();
    await dialog.getByRole('button', { name: '复制 JSON', exact: true }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), rawText, '关闭解析后恢复复制原展示形式');
    await page.getByRole('button', { name: '关闭 JSON' }).click();
    assert.deepEqual(errors, [], '页面无运行错误');
    console.log('结果表格验证通过：悬停复制、字号与圆角、右键预览和复制、目标高亮、JSON/JSONB查看、整行查看、NULL区分、键盘与失败重试');
} finally {
    await browser?.close();
    await server.close();
}
