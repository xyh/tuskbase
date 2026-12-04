import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
let browser;
try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
        const connection = encodeURIComponent(JSON.stringify(['test', 'postgres']));
        window.calls = [];
        window.tuskbase = { database: {
            query: async (_config, sql, values, readOnly) => {
                window.calls.push({ sql, values, readOnly });
                if (window.holdQuery) await new Promise(resolve => { window.releaseQuery = resolve; });
                if (window.failQuery) throw new Error('测试查询失败');
                return { columns: ['name'], rows: [[window.nextRow || 'Alice']], elapsedMs: 1, truncated: false };
            },
            tables: async () => [{ schema: 'public', name: 'people', kind: 'table' }],
            columns: async () => [{ name: 'name', type: 'text', nullable: false, primary: false }],
            databases: async () => [{ name: 'postgres' }], test: async () => true,
        } };
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id: 'test', name: 'Test', type: 'direct', direct: { host: 'localhost', port: 5432, database: 'postgres', username: 'test', password: '', ssl: 'disable' } }]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([connection]));
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    const table = page.getByRole('button', { name: 'people', exact: true });
    await table.waitFor();
    await table.dblclick(); await page.getByRole('tab', { name: 'people' }).waitFor();
    await table.dblclick(); await table.dblclick();
    const tabs = page.getByRole('tab', { name: 'people' });
    await page.waitForFunction(() => document.querySelectorAll('[role="tab"]').length === 3);
    assert.equal(await tabs.count(), 3);
    await page.getByRole('navigation', { name: '数据表' }).waitFor();
    await page.locator('[aria-label="查询结果内容"] tbody').getByText('Alice').waitFor();
    await page.evaluate(() => { window.holdQuery = true; window.nextRow = 'Bob'; });
    await page.getByRole('button', { name: '运行 SQL' }).click();
    await page.getByRole('status', { name: '正在执行查询' }).waitFor();
    assert.equal(await page.locator('[aria-label="查询结果内容"] tbody').getByText('Alice').count(), 1, '加载期间保留旧数据');
    assert.ok(await page.locator('#result-panel thead th').filter({ hasText: 'name' }).count() > 0, '加载期间保留表头');
    await page.evaluate(() => { window.holdQuery = false; window.releaseQuery(); });
    await page.locator('[aria-label="查询结果内容"] tbody').getByText('Bob').waitFor();
    await page.evaluate(() => { window.failQuery = true; });
    await page.getByRole('button', { name: '运行 SQL' }).click();
    await page.getByRole('alert').filter({ hasText: '测试查询失败' }).waitFor();
    assert.equal(await page.locator('[aria-label="查询结果内容"] tbody').getByText('Bob').count(), 1, '查询失败保留旧结果');
    await page.evaluate(() => { window.failQuery = false; });
    const sql = page.getByRole('textbox', { name: 'SQL 编辑器' });
    await page.waitForFunction(() => document.querySelector('[aria-label="SQL 编辑器"].cm-content')?.textContent.includes('LIMIT 50'));
    assert.equal(await sql.getAttribute('contenteditable'), 'true');
    await page.getByRole('button', { name: '添加条件', exact: true }).click();
    await page.getByRole('textbox', { name: '条件 1 值', exact: true }).fill('Alice');
    await page.locator('#query-panel').getByRole('button', { name: /^应用并运行/ }).click();
    await page.waitForFunction(() => window.calls.some(call => call.sql.includes('$1')));
    await page.waitForFunction(() => document.querySelector('[aria-label="SQL 编辑器"].cm-content')?.textContent.includes('E\'Alice\''));
    const resize = page.getByRole('separator', { name: '调整 SQL 编辑器高度' });
    const editorBox = page.getByRole('region', { name: '当前查询 SQL' }).locator('div.overflow-hidden').first();
    const beforeHeight = (await editorBox.boundingBox()).height;
    const handle = await resize.boundingBox();
    await page.mouse.move(handle.x + 50, handle.y); await page.mouse.down();
    await page.mouse.move(handle.x + 50, handle.y + 40, { steps: 4 }); await page.mouse.up();
    assert.ok((await editorBox.boundingBox()).height >= beforeHeight + 35, '拖动上边界调整编辑器高度');
    assert.ok((await page.getByRole('button', { name: '编辑 SQL' }).boundingBox()).y < (await editorBox.boundingBox()).y,
        '操作行位于编辑器上方');
    await page.getByRole('button', { name: '编辑 SQL' }).click();
    await page.getByRole('dialog', { name: '转为原生查询' }).getByRole('button', { name: '取消' }).click();
    assert.equal(await page.getByRole('button', { name: '编辑 SQL' }).isEnabled(), true);
    await page.getByRole('button', { name: '编辑 SQL' }).click();
    await page.getByRole('dialog', { name: '转为原生查询' }).getByRole('button', { name: '确认转换' }).click();
    await page.getByText('当前为原生查询，无法使用 Query Builder。').waitFor();
    await sql.click(); await page.keyboard.press('Meta+A'); await page.keyboard.insertText('SELECT 123 AS value');
    await page.getByRole('button', { name: '运行 SQL' }).click();
    await page.waitForFunction(() => window.calls.some(call => call.sql.trim() === 'SELECT 123 AS value'));
    await tabs.first().click();
    assert.equal(await page.getByRole('button', { name: '编辑 SQL' }).count(), 1);
    assert.ok((await sql.innerText()).includes('LIMIT 50'));
    await tabs.last().click();
    assert.ok((await sql.innerText()).includes('SELECT 123 AS value'));
    await page.reload();
    await page.getByText('当前为原生查询，无法使用 Query Builder。').waitFor();
    assert.equal(await tabs.count(), 3);
    assert.ok((await sql.innerText()).includes('SELECT 123 AS value'));
    assert.deepEqual(errors, []);
    console.log('Independent query tabs, builder execution, conversion, SQL editing and persistence passed');
} finally { await browser?.close(); await server.close(); }
