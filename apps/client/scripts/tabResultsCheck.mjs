import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

// 用开发入口覆盖StrictMode，所有数据库请求均为模拟数据
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
const connection = encodeURIComponent(JSON.stringify(['mock', 'postgres']));
const builder = { schema: 'public', table: '', columns: [], logic: 'AND', filters: [], orderBy: '', direction: 'ASC', limit: 50, offset: 0 };
const tabs = ['fresh_rows', 'slow_rows', 'loaded_rows'].map(table => ({
    id: JSON.stringify([connection, 'public', table]), connection, builder: { ...builder, table }, mode: 'builder', sql: 'SELECT 1',
}));
let browser;
try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    const requests = [];
    let holdSlow = true;
    let releaseSlow;
    let releaseLate;
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ connection, tabs }) => {
        if (localStorage.getItem('tab-results-check-seeded')) return;
        localStorage.setItem('tab-results-check-seeded', 'true');
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{
            id: 'mock', name: 'Tab回归模拟连接', type: 'proxy', url: 'http://127.0.0.1:31012', token: 'mock-only', instanceId: 'mock', database: 'postgres',
        }]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([connection]));
        localStorage.setItem('tuskbase.tabs.v1', JSON.stringify({ tabs, active: tabs.at(-1).id }));
    }, { connection, tabs });
    const count = table => requests.filter(request => request.table === table).length;
    async function waitCount(table, expected) {
        for (let attempt = 0; attempt < 100 && count(table) < expected; attempt++) await new Promise(resolve => setTimeout(resolve, 20));
        assert.equal(count(table), expected, `${table}请求次数正确`);
    }
    await page.route('**/v2/**', async route => {
        const path = new URL(route.request().url()).pathname;
        let body;
        if (path.endsWith('/schemas/list')) body = { schemas: [{ name: 'public' }] };
        else if (path.endsWith('/tables/list')) body = { tables: ['fresh_rows', 'slow_rows', 'loaded_rows', 'empty_rows', 'failed_rows', 'late_rows']
            .map(name => ({ schema: 'public', name, kind: 'table' })) };
        else if (path.endsWith('/columns/list')) body = { columns: [{ name: 'source', type: 'text', nullable: false, primaryKey: false }] };
        else if (path.endsWith('/queries/execute')) {
            const request = route.request().postDataJSON();
            const table = request.sql.match(/FROM "public"\."([^"]+)"/)?.[1] || 'raw';
            requests.push({ ...request, table });
            const sequence = count(table);
            if (table === 'slow_rows' && holdSlow) await new Promise(resolve => { releaseSlow = resolve; });
            if (table === 'late_rows') await new Promise(resolve => { releaseLate = resolve; });
            if (table === 'failed_rows' && sequence === 1) {
                await route.fulfill({ status: 500, json: { error: { message: '模拟加载失败' } } });
                return;
            }
            body = { columns: [{ name: 'source', typeOid: 25 }], rows: table === 'empty_rows' ? [] : [[`${table}:${sequence}`]], elapsedMs: 1, truncated: false };
        } else if (path.endsWith('/databases/list')) body = { databases: [{ name: 'postgres' }] };
        else body = { instances: [{ id: 'mock', name: 'mock' }], protocolVersion: '2.0' };
        await route.fulfill({ json: body }).catch(() => { /* 被取消的模拟请求无需返回 */ });
    });
    const content = page.locator('[aria-label="查询结果内容"]');
    async function expectResult(text) {
        await content.getByText(text, { exact: true }).waitFor();
    }
    const tab = name => page.getByRole('tab', { name, exact: true });
    const table = name => page.getByRole('button', { name, exact: true });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    await expectResult('loaded_rows:1');
    assert.equal(count('loaded_rows'), 1, '恢复激活Tab自动加载，StrictMode不重复请求');
    assert.equal(requests[0].readOnly, true, '自动补载始终使用只读请求');
    await tab('loaded_rows').click();
    await page.waitForTimeout(100);
    assert.equal(count('loaded_rows'), 1, '点击已加载的当前Tab不重查');

    await tab('slow_rows').click();
    await waitCount('slow_rows', 1);
    await tab('loaded_rows').click();
    await expectResult('loaded_rows:1');
    holdSlow = false;
    await page.getByRole('button', { name: '关闭 public.loaded_rows', exact: true }).click();
    await expectResult('slow_rows:2');
    assert.equal(await tab('slow_rows').getAttribute('aria-selected'), 'true', '关闭当前Tab后激活邻居');
    releaseSlow();
    await page.waitForTimeout(100);
    await expectResult('slow_rows:2');
    assert.equal(count('slow_rows'), 2, '被取消的Tab再次激活时自动补载');

    await table('empty_rows').click();
    await content.waitFor();
    await waitCount('empty_rows', 1);
    assert.equal(await content.locator('tbody tr').count(), 0, '零行结果正常展示空表');
    await tab('slow_rows').click();
    await expectResult('slow_rows:2');
    await tab('empty_rows').click();
    await content.waitFor();
    await page.waitForTimeout(100);
    assert.equal(count('empty_rows'), 1, '空表也是已加载，切回不重查');
    assert.equal(await content.locator('tbody tr').count(), 0);

    await table('failed_rows').click();
    await page.getByRole('alert').filter({ hasText: '模拟加载失败' }).waitFor();
    await page.waitForTimeout(250);
    assert.equal(count('failed_rows'), 1, '失败后不自动循环重试');
    await tab('failed_rows').click();
    await expectResult('failed_rows:2');
    assert.equal(count('failed_rows'), 2, '显式点击失败Tab可重试');
    const beforeInactiveClose = requests.length;
    await tab('empty_rows').hover();
    await page.getByRole('button', { name: '关闭 public.empty_rows', exact: true }).click();
    await expectResult('failed_rows:2');
    assert.equal(requests.length, beforeInactiveClose, '关闭非当前Tab不影响当前结果');

    await tab('fresh_rows').click({ button: 'right' });
    await page.getByRole('menuitem', { name: '关闭其他', exact: true }).click();
    await expectResult('fresh_rows:1');
    assert.equal(await page.getByRole('tab').count(), 1, '批量关闭后无缓存邻居也能自动加载');
    await page.getByRole('button', { name: 'Raw SQL', exact: true }).click();
    const editor = page.locator('.cm-content[aria-label="SQL 编辑器"]');
    await editor.fill('SELECT 42');
    await page.waitForTimeout(100);
    assert.equal(count('raw'), 0, '修改查询模式和SQL不触发自动重跑');
    await page.getByRole('switch', { name: '写保护' }).click();
    await page.getByRole('button', { name: '运行 ⌘ R', exact: true }).click();
    await expectResult('raw:1');
    assert.equal(requests.at(-1).readOnly, false, '手动运行遵循写保护设置');
    await page.reload();
    await expectResult('raw:2');
    assert.equal(count('raw'), 2, '刷新后当前Tab重新加载一次');
    assert.equal(requests.at(-1).readOnly, true, '恢复Raw SQL仍只读，不自动重放写操作');

    await table('late_rows').click();
    await waitCount('late_rows', 1);
    await tab('late_rows').click({ button: 'right' });
    await page.getByRole('menuitem', { name: '关闭全部', exact: true }).click();
    assert.equal(await page.getByRole('tab').count(), 0);
    releaseLate();
    await page.waitForTimeout(100);
    assert.equal(await content.count(), 0, '关闭全部后迟到请求不能重新显示结果');
    await table('loaded_rows').click();
    await expectResult('loaded_rows:2');
    assert.deepEqual(errors, [], '无页面运行错误');
    console.log('Tab结果验证通过：恢复自动加载、StrictMode去重、取消后补载、关闭邻居补载、空表缓存、失败重试、结果隔离、批量关闭、只读自动请求和手动运行');
} finally {
    await browser?.close();
    await server.close();
}
