import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { runDirect } = require('../src/main/database/direct.cjs');
const modulePath = '/@fs' + new URL('../src/renderer/api/instances.ts', import.meta.url).pathname;
const historyPath = '/@fs' + new URL('../src/renderer/service/sqlHistory.ts', import.meta.url).pathname;
const id = 'instance-check';
const connectionId = encodeURIComponent(JSON.stringify([id, 'postgres']));
const config = { host: 'localhost', port: 5432, database: 'postgres', username: 'manager', password: 'test-only', ssl: 'disable' };
const state = {
    currentUser: 'manager', canCreateDatabase: true, maxIdentifierLength: 63,
    databases: [
        { name: 'analytics', owner: 'manager', encoding: 'UTF8', canConnect: true, canDelete: true },
        { name: 'blocked', owner: 'postgres', encoding: 'UTF8', canConnect: false, canDelete: false },
        { name: 'postgres', owner: 'postgres', encoding: 'UTF8', canConnect: true, canDelete: false },
    ],
};
const requests = [];
const records = [];
let live = false;
let creationFailure = '';
let deletionFailure = '';
let metadataFailure = '';
let container;
let browser;
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('instanceCheckQuery', async (direct, sql, values, readOnly, history) => {
        requests.push({ sql, values, readOnly, history });
        if (live) return runDirect(direct, 'query', { sql, values, readOnly, history }, record => records.push(record));
        if (sql.startsWith('CREATE DATABASE')) {
            await delay(100);
            if (creationFailure) throw new Error(creationFailure);
            const name = sql.slice('CREATE DATABASE "'.length, -1).replaceAll('""', '"');
            if (state.databases.some(item => item.name === name)) throw new Error('database already exists');
            state.databases.push({ name, owner: state.currentUser, encoding: 'UTF8', canConnect: true, canDelete: true });
            return { columns: [], rows: [], elapsedMs: 1, truncated: false };
        }
        if (sql.startsWith('DROP DATABASE')) {
            await delay(100);
            if (deletionFailure) throw new Error(deletionFailure);
            const name = sql.slice('DROP DATABASE "'.length, -1).replaceAll('""', '"');
            state.databases = state.databases.filter(item => item.name !== name);
            return { columns: [], rows: [], elapsedMs: 1, truncated: false };
        }
        if (metadataFailure) throw new Error(metadataFailure);
        return { columns: ['instance'], rows: [[JSON.stringify(state)]], elapsedMs: 1, truncated: false };
    });
    await page.addInitScript(({ config, id, connectionId }) => {
        window.tuskbase = { database: {
            query: (...args) => window.instanceCheckQuery(...args),
            tables: async () => [], columns: async () => [], databases: async () => [{ name: 'postgres' }], test: async () => true,
        } };
        if (localStorage.getItem('instance-check-seeded')) return;
        localStorage.setItem('instance-check-seeded', 'true');
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id, name: '测试实例', type: 'direct', direct: config }]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([connectionId]));
    }, { config, id, connectionId });
    await page.goto(base);
    const dialog = page.getByRole('dialog', { name: '管理实例', exact: true });
    const table = dialog.getByRole('table');
    async function openManager(expectedProtected = true) {
        const trigger = page.getByRole('button', { name: /^测试实例/, includeHidden: true });
        await trigger.click({ button: 'right' });
        assert.equal(await trigger.evaluate(element => getComputedStyle(element).outlineStyle), 'none', '实例右键不显示原生彩色焦点框');
        await page.getByRole('menuitem', { name: '管理实例', exact: true }).click();
        await dialog.waitFor();
        await table.getByRole('button', { name: '连接数据库 postgres', exact: true }).waitFor();
        assert.equal(await dialog.getByRole('switch', { name: '写保护' }).getAttribute('aria-checked'), String(expectedProtected), '弹窗使用工作台的共享写保护状态');
        assert.equal(await page.locator('#query-panel [role="switch"]').getAttribute('aria-checked'), String(expectedProtected), '内外写保护保持同步');
        if (expectedProtected) assert.ok(await dialog.getByRole('button', { name: '新建数据库', exact: true }).isDisabled(), '开启写保护时不能新建');
    }
    async function openCreate() {
        const toggle = dialog.getByRole('switch', { name: '写保护' });
        if (await toggle.getAttribute('aria-checked') === 'true') await toggle.click();
        await dialog.getByRole('button', { name: '新建数据库', exact: true }).click();
    }
    async function beginDelete(name) {
        await dialog.getByRole('button', { name: '数据库操作 ' + name, exact: true }).click();
        await page.getByRole('menuitem', { name: '删除数据库', exact: true }).click();
        return page.getByRole('dialog', { name: '确认删除数据库', exact: true });
    }
    async function secondDelete(name) {
        const first = await beginDelete(name);
        await first.getByRole('button', { name: '继续删除', exact: true }).click();
        return page.getByRole('dialog', { name: '输入删除确认', exact: true });
    }
    async function confirmDelete(name) {
        const second = await secondDelete(name);
        await second.getByRole('textbox', { name: '确认短语', exact: true }).fill('delete ' + name);
        await second.getByRole('button', { name: '删除数据库', exact: true }).click();
    }
    await openManager();
    await dialog.getByRole('button', { name: '关闭实例管理' }).click();
    await page.getByRole('switch', { name: '写保护' }).click();
    await openManager(false);
    await dialog.getByRole('switch', { name: '写保护' }).click();
    assert.equal(await page.locator('#query-panel [role="switch"]').getAttribute('aria-checked'), 'true', '弹窗开启写保护同步更新外部开关');
    assert.equal(await dialog.locator('header [aria-label="实例信息"]').innerText(), '测试实例', '直连标题栏仅显示实例名，不再拼接网址');
    assert.ok(await dialog.locator('header h2').evaluate(element => element.classList.contains('sr-only')), '管理实例仅保留为无障碍名称，不占据可见标题栏');
    assert.equal(await table.locator('tbody tr').count(), 3, '实例树右键打开真实管理弹窗');
    assert.ok(await dialog.getByRole('button', { name: '连接数据库 postgres', exact: true }).isDisabled(), '已连接数据库不可重复连接');
    assert.ok(await dialog.getByRole('button', { name: '连接数据库 blocked', exact: true }).isDisabled(), '不可连接数据库明确禁用');
    assert.ok(requests.every(request => request.readOnly === true && request.history.source === 'management'), '读取管理目录始终只读并标记来源');
    await dialog.getByRole('textbox', { name: '搜索数据库' }).fill('ANAL');
    assert.equal(await table.locator('tbody tr').count(), 1, '数据库搜索忽略大小写');
    await dialog.getByRole('textbox', { name: '搜索数据库' }).fill('no_such_database');
    await dialog.getByText('没有匹配的数据库', { exact: true }).waitFor();
    await dialog.getByRole('textbox', { name: '搜索数据库' }).fill('');
    await openCreate();
    const input = dialog.getByRole('textbox', { name: '数据库名称', exact: true });
    const submit = dialog.getByRole('button', { name: '创建数据库', exact: true });
    assert.ok(await submit.isDisabled(), '名称为空时不能提交');
    await input.fill('postgres');
    await dialog.getByRole('alert').filter({ hasText: '已存在同名数据库' }).waitFor();
    assert.ok(await submit.isDisabled(), '同名数据库不重复创建');
    await input.fill('数'.repeat(22));
    await dialog.getByRole('alert').filter({ hasText: '63 个 UTF-8 字节' }).waitFor();
    assert.ok(await submit.isDisabled(), '按字节限制多字节名称，防止PostgreSQL静默截断');
    const quotedName = 'Demo_中文 " quoted';
    await input.fill(quotedName);
    await dialog.getByRole('switch', { name: '写保护' }).click();
    assert.ok(await submit.isDisabled(), '开启写保护后已展开表单也不能提交');
    const writesWhileLocked = requests.filter(request => request.sql.startsWith('CREATE DATABASE')).length;
    await input.evaluate(element => element.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    assert.equal(requests.filter(request => request.sql.startsWith('CREATE DATABASE')).length, writesWhileLocked, '程序化提交也不能绕过共享写保护');
    await dialog.getByRole('switch', { name: '写保护' }).click();
    await mkdir(new URL('../../../.agentism/work/files/', import.meta.url), { recursive: true });
    await page.screenshot({ path: new URL('../../../.agentism/work/files/instance-manager-create.png', import.meta.url).pathname });
    const beforeCreate = requests.filter(request => request.sql.startsWith('CREATE DATABASE')).length;
    await input.evaluate(element => {
        element.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        element.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await dialog.getByRole('status').filter({ hasText: `已创建数据库“${quotedName}”` }).waitFor();
    const newConnect = dialog.getByRole('button', { name: `连接数据库 ${quotedName}`, exact: true });
    await newConnect.waitFor();
    await page.waitForFunction(() => !document.querySelector('[aria-label="刷新数据库列表"]').disabled);
    const creation = requests.filter(request => request.sql.startsWith('CREATE DATABASE'));
    assert.equal(creation.length, beforeCreate + 1, '快速重复提交只执行一次CREATE DATABASE');
    assert.equal(creation.at(-1).sql, 'CREATE DATABASE "Demo_中文 "" quoted"', '名称完整引用并正确转义双引号');
    assert.equal(creation.at(-1).readOnly, false, 'CREATE DATABASE独立执行，不放入只读事务');
    assert.equal(creation.at(-1).history.source, 'management');
    assert.equal(await newConnect.isDisabled(), false, '创建后刷新并可连接');
    await newConnect.click();
    await dialog.getByRole('status').filter({ hasText: `已连接数据库“${quotedName}”` }).waitFor();
    assert.ok(await newConnect.isDisabled(), '连接新数据库后同步已连接状态');
    await page.screenshot({ path: new URL('../../../.agentism/work/files/instance-manager.png', import.meta.url).pathname });

    // 删除必须经过两个弹窗，输入逐字相等；关闭任一步都不发SQL。
    await dialog.getByRole('switch', { name: '写保护' }).click();
    await dialog.getByRole('button', { name: '数据库操作 ' + quotedName, exact: true }).click();
    assert.equal(await page.getByRole('menuitem', { name: '删除数据库', exact: true }).getAttribute('aria-disabled'), 'true');
    await page.keyboard.press('Escape');
    await dialog.getByRole('switch', { name: '写保护' }).click();
    await dialog.getByRole('button', { name: '数据库操作 postgres', exact: true }).click();
    assert.equal(await page.getByRole('menuitem', { name: '删除数据库', exact: true }).getAttribute('aria-disabled'), 'true', '维护库不能删除');
    await page.keyboard.press('Escape');
    const beforeDelete = requests.filter(item => item.sql.startsWith('DROP DATABASE')).length;
    await (await beginDelete(quotedName)).getByRole('button', { name: '取消', exact: true }).click();
    await dialog.waitFor();
    const second = await secondDelete(quotedName);
    const confirmation = second.getByRole('textbox', { name: '确认短语', exact: true });
    const removeButton = second.getByRole('button', { name: '删除数据库', exact: true });
    for (const wrong of ['', quotedName, 'DELETE ' + quotedName, 'delete ' + quotedName.toLowerCase(), 'delete ' + quotedName + ' ']) {
        await confirmation.fill(wrong);
        assert.ok(await removeButton.isDisabled(), '大小写和空格必须精确匹配');
        await confirmation.evaluate(element => element.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
    }
    await confirmation.fill('delete ' + quotedName);
    assert.ok(await removeButton.isEnabled());
    await second.getByRole('button', { name: '取消', exact: true }).click();
    assert.equal(requests.filter(item => item.sql.startsWith('DROP DATABASE')).length, beforeDelete, '两步中任意取消都不会删除');
    deletionFailure = '数据库仍被其他会话使用';
    await confirmDelete(quotedName);
    await dialog.locator('footer').getByRole('alert').filter({ hasText: deletionFailure }).waitFor();
    assert.ok(await newConnect.isDisabled(), '失败保留已有连接');
    await delay(200);
    assert.equal(requests.filter(item => item.sql.startsWith('DROP DATABASE')).length, beforeDelete + 1, '失败不重试');
    deletionFailure = '';
    const finalConfirm = await secondDelete(quotedName);
    const exactInput = finalConfirm.getByRole('textbox', { name: '确认短语', exact: true });
    assert.equal(await exactInput.inputValue(), '', '重新打开不保留上次确认短语');
    await exactInput.fill('delete ' + quotedName);
    await page.waitForTimeout(200);
    assert.ok(await finalConfirm.getByRole('button', { name: '删除数据库', exact: true }).isEnabled());
    await page.screenshot({ path: new URL('../../../.agentism/work/files/instance-manager-delete.png', import.meta.url).pathname });
    await exactInput.evaluate(element => {
        element.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        element.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await dialog.getByRole('status').filter({ hasText: '已删除数据库“' + quotedName + '”' }).waitFor();
    await newConnect.waitFor({ state: 'hidden' });
    const drops = requests.filter(item => item.sql.startsWith('DROP DATABASE'));
    assert.equal(drops.length, beforeDelete + 2, '重复提交只发送一次删除');
    assert.equal(drops.at(-1).sql, 'DROP DATABASE "Demo_中文 "" quoted"');
    assert.equal(drops.at(-1).readOnly, false, '删除在事务外独立执行');
    assert.equal(drops.at(-1).history.source, 'management');
    assert.ok(!(await page.evaluate(() => localStorage.getItem('tuskbase.active-connections.v1'))).includes(encodeURIComponent(quotedName)), '成功移除本地连接');

    state.canCreateDatabase = false;
    await dialog.getByRole('button', { name: '刷新数据库列表' }).click();
    await dialog.getByText('无创建数据库权限', { exact: true }).waitFor();
    assert.ok(await dialog.getByRole('button', { name: '新建数据库', exact: true }).isDisabled(), '无CREATEDB权限时禁止创建');
    state.canCreateDatabase = true;
    metadataFailure = '模拟目录读取失败';
    await dialog.getByRole('button', { name: '刷新数据库列表' }).click();
    await dialog.getByRole('alert').filter({ hasText: metadataFailure }).waitFor();
    metadataFailure = '';
    await dialog.getByRole('button', { name: '刷新数据库列表' }).click();
    await page.waitForFunction(() => !document.querySelector('[aria-label="刷新数据库列表"]').disabled);
    await openCreate();
    creationFailure = 'permission denied to create database';
    await input.fill('denied_database');
    const tableTop = (await table.boundingBox()).y;
    await submit.click();
    await dialog.getByRole('alert').filter({ hasText: creationFailure }).waitFor();
    assert.equal(await dialog.locator('footer').getByRole('alert').count(), 1, '创建错误仅在弹窗底部显示');
    assert.ok(await dialog.locator('footer').evaluate(element => element.classList.contains('bg-red-50')), '错误栏使用浅红色背景');
    assert.equal((await table.boundingBox()).y, tableTop, '报错不在内容中间插入行或挤动表格');
    await page.screenshot({ path: new URL('../../../.agentism/work/files/instance-manager-error.png', import.meta.url).pathname });
    const failedCount = requests.filter(request => request.sql === 'CREATE DATABASE "denied_database"').length;
    await delay(200);
    assert.equal(requests.filter(request => request.sql === 'CREATE DATABASE "denied_database"').length, failedCount, '创建失败不自动重试');
    assert.equal(await input.inputValue(), 'denied_database', '失败后保留名称供修改');
    creationFailure = '';
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await page.setViewportSize({ width: 600, height: 700 });
    assert.ok((await dialog.boundingBox()).width <= 570, '小屏弹窗不超出视口');
    assert.ok((await dialog.boundingBox()).height <= 595, '小屏列表在弹窗内滚动');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.getByRole('button', { name: '测试实例', exact: true }).getAttribute('aria-expanded'), 'true', '管理弹窗不意外折叠实例树');
    await openManager(false);
    await dialog.getByRole('button', { name: '关闭实例管理' }).click();
    await dialog.waitFor({ state: 'hidden' });

    // 2.0所有业务参数只走POST JSON；专用管理接口不借用SQL接口。
    await page.setViewportSize({ width: 1440, height: 960 });
    const allowed = ['postgres', 'analytics'];
    const proxyQueries = [];
    let instanceLabel = '代理实例';
    let proxyMetadataFailure = false;
    let protocolVersion = '2.0';
    let deletionSupported = true;
    let createStatus = 201;
    let deleteStatus = 200;
    const proxyCreates = [];
    const proxyDeletes = [];
    await page.route('**/v2/**', async route => {
        const url = new URL(route.request().url());
        const request = route.request().postDataJSON();
        assert.equal(route.request().method(), 'POST');
        assert.equal(url.search, '', '参数不放在URL中');
        let body;
        if (url.pathname === '/v2/info') body = { protocolVersion, capabilities: { instanceManagement: true, databaseDeletion: deletionSupported } };
        else if (url.pathname === '/v2/instances/list') body = { instances: [{ id: 'sample', name: instanceLabel }] };
        else if (url.pathname === '/v2/schemas/list') body = { schemas: [] };
        else if (url.pathname === '/v2/instances/inspect') {
            if (proxyMetadataFailure) { await route.fulfill({ status: 503, json: { error: { message: '模拟管理接口不可用' } } }); return; }
            body = { ...state, maintenanceDatabase: 'postgres', databases: state.databases.filter(item => allowed.includes(item.name)) };
        } else if (url.pathname === '/v2/databases/create') {
            proxyCreates.push(request);
            assert.deepEqual(Object.keys(request), ['instanceId', 'database'], '只发送实例和数据库名，不发送SQL、readOnly或确认流程');
            const name = request.database;
            const execution = { database: 'postgres', sql: 'CREATE DATABASE /* reported */ "' + name.replaceAll('"', '""') + '"', elapsedMs: 7, status: 'success' };
            if (createStatus !== 201) { await route.fulfill({ status: createStatus, json: { error: { code: 'CONFLICT', message: '同名数据库已存在' }, execution: { ...execution, status: 'error' } } }); return; }
            allowed.push(name);
            state.databases.push({ name, owner: 'manager', encoding: 'UTF8', canConnect: true, canDelete: true });
            await route.fulfill({ status: 201, json: { database: { name }, execution } }); return;
        } else if (url.pathname === '/v2/databases/delete') {
            proxyDeletes.push(request);
            assert.deepEqual(Object.keys(request), ['instanceId', 'database'], '删除没有确认短语或readOnly字段');
            const name = request.database;
            const execution = { database: 'postgres', sql: 'DROP DATABASE /* reported */ "' + name.replaceAll('"', '""') + '"', elapsedMs: 9, status: 'success' };
            if (deleteStatus !== 200) { await route.fulfill({ status: deleteStatus, json: { error: { code: 'CONFLICT', message: '数据库仍被其他会话使用' }, execution: { ...execution, status: 'error' } } }); return; }
            allowed.splice(allowed.indexOf(name), 1);
            state.databases = state.databases.filter(item => item.name !== name);
            body = { database: { name }, execution };
        } else if (url.pathname === '/v2/databases/list') body = { databases: allowed.map(name => ({ name })) };
        else if (url.pathname === '/v2/queries/execute') { proxyQueries.push(request); throw new Error('管理操作不应走任意SQL接口'); }
        else throw new Error('未预期的请求 ' + url.pathname);
        assert.ok(!('readOnly' in request), '普通接口不带readOnly');
        await route.fulfill({ json: body });
    });
    await page.evaluate(({ id }) => {
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id, name: '测试实例', type: 'proxy', url: 'http://127.0.0.1:31012', token: 'test-only', instanceId: 'sample', database: 'postgres' }]));
    }, { id });
    await page.reload();
    await openManager();
    assert.equal(await table.locator('tbody tr').count(), 2, '不展示授权列表外数据库');
    assert.equal(await dialog.getByRole('alert').count(), 0);
    assert.equal(await dialog.locator('header [aria-label="实例信息"] > span').count(), 3, '代理名和实例名为独立元素');
    await dialog.locator('header').getByText('代理实例', { exact: true }).waitFor();
    assert.ok(await dialog.evaluate(element => element.classList.contains('rounded-3xl')));
    await page.screenshot({ path: new URL('../../../.agentism/work/files/instance-manager-proxy.png', import.meta.url).pathname });
    instanceLabel = '';
    await page.reload();
    await openManager();
    assert.equal(await dialog.locator('header [aria-label="实例信息"] > span').count(), 1, '不以ID兜底名称');
    instanceLabel = '真实实例名称';
    proxyMetadataFailure = true;
    await page.reload();
    await page.locator('#database-panel').getByText(instanceLabel, { exact: true }).waitFor();
    await page.getByRole('button', { name: /^测试实例/ }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '管理实例', exact: true }).click();
    await dialog.locator('footer').getByRole('alert').filter({ hasText: '模拟管理接口不可用' }).waitFor();
    await dialog.locator('header').getByText(instanceLabel, { exact: true }).waitFor();
    protocolVersion = '1.1'; proxyMetadataFailure = false;
    await page.reload();
    await page.getByRole('button', { name: /^测试实例/ }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '管理实例', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: '协议版本不兼容' }).waitFor();
    protocolVersion = '2.0'; deletionSupported = false;
    await page.reload(); await openManager();
    await dialog.getByRole('switch', { name: '写保护' }).click();
    await dialog.getByRole('button', { name: '数据库操作 analytics', exact: true }).click();
    assert.equal(await page.getByRole('menuitem', { name: '删除数据库', exact: true }).getAttribute('aria-disabled'), 'true', '无能力时不允许删除');
    await page.keyboard.press('Escape');
    deletionSupported = true;
    await page.reload(); await openManager(); await openCreate();
    await input.fill('Proxy_Created_中文'); await submit.click();
    const proxyConnect = dialog.getByRole('button', { name: '连接数据库 Proxy_Created_中文', exact: true });
    await proxyConnect.waitFor();
    assert.equal(proxyCreates.length, 1);
    assert.equal(proxyQueries.length, 0, '管理不借用SQL接口');
    const creationAudit = await page.evaluate(async path => {
        const { listSqlHistory } = await import(path);
        return (await listSqlHistory({ search: 'Proxy_Created_中文' })).rows;
    }, historyPath);
    assert.equal(creationAudit[0].sql, 'CREATE DATABASE /* reported */ "Proxy_Created_中文"');
    assert.equal(creationAudit[0].elapsedMs, 7);
    await proxyConnect.click();
    await dialog.getByRole('status').filter({ hasText: '已连接数据库“Proxy_Created_中文”' }).waitFor();
    deleteStatus = 409;
    await confirmDelete('Proxy_Created_中文');
    await dialog.locator('footer').getByRole('alert').filter({ hasText: '数据库仍被其他会话使用' }).waitFor();
    assert.equal(proxyDeletes.length, 1, '删除失败不自动重试');
    assert.ok(await proxyConnect.isDisabled(), '删除失败保留连接');
    deleteStatus = 200;
    await confirmDelete('Proxy_Created_中文');
    await dialog.getByRole('status').filter({ hasText: '已删除数据库“Proxy_Created_中文”' }).waitFor();
    assert.equal(proxyDeletes.length, 2);
    const deletionAudit = await page.evaluate(async path => {
        const { listSqlHistory } = await import(path);
        return (await listSqlHistory({ search: 'DROP DATABASE /* reported */' })).rows;
    }, historyPath);
    assert.equal(deletionAudit[0].sql, 'DROP DATABASE /* reported */ "Proxy_Created_中文"');
    assert.equal(deletionAudit[0].elapsedMs, 9);
    assert.equal(deletionAudit[0].status, 'success');
    assert.ok(deletionAudit.some(item => item.status === 'error'));
    createStatus = 409;
    await openCreate(); await input.fill('Proxy_conflict'); await submit.click();
    await dialog.locator('footer').getByRole('alert').filter({ hasText: '同名数据库已存在' }).waitFor();
    assert.equal(proxyCreates.length, 2);
    await page.evaluate(() => window.dispatchEvent(new Event('tuskbase:leave-workbench')));
    await dialog.waitFor({ state: 'hidden' });

    // 验证服务级输入校验，不能绕过UI用空值、NUL或超长名字发送SQL
    await page.evaluate(async path => {
        const { databaseNameError } = await import(path);
        if (!databaseNameError('bad\0name', 63) || !databaseNameError(' ', 63) || !databaseNameError('汉'.repeat(22), 63)) throw new Error('数据库名称校验失败');
    }, modulePath);

    if (process.env.TUSKBASE_INSTANCE_DB_TEST === '1') {
        // 仅使用临时容器和回环随机端口，绝不连接用户已有实例
        const containerName = `tuskbase-instance-check-${randomUUID().slice(0, 8)}`;
        container = execFileSync('docker', ['run', '--pull=never', '--rm', '-d', '--name', containerName,
            '-e', 'POSTGRES_PASSWORD=instance-manager-test-only', '-p', '127.0.0.1::5432', 'postgres:15-alpine'], { encoding: 'utf8' }).trim();
        const published = execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim();
        const direct = { ...config, host: '127.0.0.1', port: Number(published.split(':').at(-1)), username: 'postgres', password: 'instance-manager-test-only' };
        let ready = false;
        for (let attempt = 0; attempt < 60; attempt++) {
            try { await runDirect(direct, 'test'); ready = true; break; } catch { await delay(250); }
        }
        assert.ok(ready, '隔离测试数据库启动成功');
        const metadata = await runDirect(direct, 'query', { sql: requests.find(item => item.sql.startsWith('SELECT json_build_object')).sql, values: [], readOnly: true });
        const rawInfo = metadata.rows[0][0];
        const nativeInfo = typeof rawInfo === 'string' ? JSON.parse(rawInfo) : rawInfo;
        assert.deepEqual(nativeInfo.databases.map(item => item.name), ['postgres']);
        assert.equal(nativeInfo.databases[0].encoding, 'UTF8');
        assert.equal(nativeInfo.databases[0].canDelete, false);
        live = true;
        await page.unroute('**/v2/**');
        await page.evaluate(({ id, direct, connectionId }) => {
            localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id, name: '测试实例', type: 'direct', direct }]));
            localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([connectionId]));
        }, { id, direct, connectionId });
        await page.reload();
        await openManager();
        assert.equal(await table.locator('tbody tr').count(), 1, '真实PostgreSQL目录排除模板数据库');
        const injectedName = 'Name"; DROP DATABASE postgres;--';
        await openCreate();
        await input.fill(injectedName);
        await submit.click();
        await dialog.getByRole('button', { name: `连接数据库 ${injectedName}`, exact: true }).waitFor();
        const actual = await runDirect(direct, 'databases');
        assert.ok(actual.some(item => item.name === injectedName), '真实创建保留大小写、引号和分号');
        assert.ok(actual.some(item => item.name === 'postgres'), '注入内容未作为第二条SQL执行');
        const completedCreate = records.filter(record => record.status === 'success' && record.sql.startsWith('CREATE DATABASE'));
        assert.equal(completedCreate.length, 1);
        assert.equal(completedCreate[0].source, 'management');
        await confirmDelete(injectedName);
        await dialog.getByRole('status').filter({ hasText: '已删除数据库“' + injectedName + '”' }).waitFor();
        const remaining = await runDirect(direct, 'databases');
        assert.ok(!remaining.some(item => item.name === injectedName));
        assert.ok(remaining.some(item => item.name === 'postgres'));
        assert.equal(records.filter(item => item.status === 'success' && item.sql.startsWith('DROP DATABASE')).length, 1);
        await runDirect(direct, 'query', { sql: 'CREATE ROLE manager_reader LOGIN PASSWORD \'test-only\'', values: [], readOnly: false });
        const restricted = { ...direct, username: 'manager_reader', password: 'test-only' };
        await page.evaluate(({ id, restricted }) => {
            localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id, name: '测试实例', type: 'direct', direct: restricted }]));
        }, { id, restricted });
        await page.reload();
        await openManager();
        await dialog.getByText('无创建数据库权限', { exact: true }).waitFor();
        assert.ok(await dialog.getByRole('button', { name: '新建数据库', exact: true }).isDisabled(), '真实普通角色不具备创建权限');
        console.log('真实PostgreSQL验证通过：隔离容器、实例目录、CREATE DATABASE独立执行、标识符注入防护、CREATEDB权限及执行记录');
    }
    assert.deepEqual(errors, [], '无页面运行错误');
    console.log('实例管理验证通过：实例右键、列表/搜索/刷新、名称和字节校验、防重复建删、两步删除确认、精确输入、取消无请求、失败保留连接、只读目录与事务外建删、连接状态、失败不重试、Proxy2.0 POST/JSON/授权/真实名称/能力边界/实际记录、小屏与离开关闭');
} finally {
    await browser?.close();
    await server.close();
    if (container) execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
}
