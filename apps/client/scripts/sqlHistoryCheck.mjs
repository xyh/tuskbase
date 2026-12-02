import assert from 'node:assert/strict';
import { mkdir,mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { _electron as electron,chromium } from 'playwright';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const mainPath = new URL('../src/main/index.cjs', import.meta.url).pathname;
const directPath = new URL('../src/main/database/direct.cjs', import.meta.url).pathname;
const storeModule = '/@fs' + new URL('../src/renderer/service/sqlHistory.ts', import.meta.url).pathname;
const connection = encodeURIComponent(JSON.stringify(['mock', 'postgres']));
const builder = { schema: 'public', table: 'demo_rows', columns: [], logic: 'AND', filters: [], orderBy: '', direction: 'ASC', limit: 50, offset: 0 };
const savedTab = { id: JSON.stringify([connection, 'public', 'demo_rows']), connection, builder, mode: 'builder', sql: 'SELECT 1' };
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
const temporary = await mkdtemp(path.join(os.tmpdir(), 'tuskbase-history-check-'));
let browser;
let native;
try {
    // 启动时应用名称与数据目录共用产品配置，覆盖正式版和开发版两个分支
    const mainRequire = createRequire(mainPath);
    const metadata = mainRequire('../../package.json');
    assert.equal(metadata.productName, 'Tuskbase');
    const { default: forge } = await import('../forge.config.mjs');
    assert.equal(forge.packagerConfig.name, metadata.productName, '安装包应用名使用产品配置');
    assert.equal(forge.packagerConfig.executableName, metadata.productName, 'macOS显示名随可执行文件名使用产品配置');
    for (const isPackaged of [true, false]) {
        const paths = { appData: temporary };
        const app = {
            isPackaged, name: '', setName(name) { this.name = name; },
            getPath: name => paths[name], setPath: (name, value) => { paths[name] = value; },
            whenReady: () => ({ then() {} }), on() {},
        };
        vm.runInNewContext(await readFile(mainPath, 'utf8'), {
            require: name => name === 'electron' ? { app, ipcMain: { handle() {} } } : mainRequire(name),
            console: { log() {} }, process, __dirname: path.dirname(mainPath),
        });
        const expected = isPackaged ? 'Tuskbase' : 'Tuskbase Dev';
        assert.equal(app.name, expected, '应用名区分正式版和开发版');
        assert.equal(paths.userData, path.join(temporary, expected), '数据目录与应用名一致');
    }
    // 在不连接数据库的前提下验证主进程每一条实际SQL，包括元数据与事务
    const directRecords = [];
    class Client {
        async connect() {}
        async end() {}
        async query(query) {
            const sql = typeof query === 'string' ? query : query.text;
            if (sql === 'SELECT failure') throw new Error('模拟直连失败');
            return { rows: [['1']], fields: [{ name: 'id', dataTypeID: 23 }], rowCount: 1 };
        }
    }
    const directModule = { exports: {} };
    vm.runInNewContext(await readFile(directPath, 'utf8'), {
        require: name => name === 'pg' ? { Client } : require(name), module: directModule, performance,
    });
    const config = { host: 'localhost', port: 5432, username: 'test', password: 'do-not-record', database: 'postgres', ssl: 'disable' };
    const history = { connectionId: 'direct', connectionName: '直连诊断', database: 'postgres', source: 'raw' };
    const record = value => directRecords.push(value);
    await directModule.exports.runDirect(config, 'query', { sql: 'SELECT $1', values: ['参数'], readOnly: true, history }, record);
    const completed = directRecords.filter(item => item.status === 'success');
    assert.deepEqual(completed.map(item => item.sql), ['BEGIN READ ONLY', 'SELECT $1', 'COMMIT']);
    assert.equal(completed[0].source, 'transaction', '事务SQL正确分类');
    assert.deepEqual(completed[1].parameters, ['参数']);
    assert.ok(!JSON.stringify(directRecords).includes(config.password), '记录不包含连接密码');
    await directModule.exports.runDirect(config, 'columns', { schema: 'public', table: 'demo_rows', history }, record);
    assert.equal(directRecords.at(-1).source, 'system', '直连元数据SQL也被记录');
    await assert.rejects(directModule.exports.runDirect(config, 'query', { sql: 'SELECT failure', values: [], history }, record));
    assert.equal(directRecords.at(-1).status, 'error');

    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    const requests = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(({ connection, savedTab }) => {
        window.tuskbase = { navigation: { onSqlHistory: listener => { window.openSqlHistory = listener; return () => {}; } } };
        if (localStorage.getItem('history-check-seeded')) return;
        localStorage.setItem('history-check-seeded', 'true');
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{
            id: 'mock', name: '模拟连接', type: 'proxy', url: 'http://127.0.0.1:31012', token: 'mock-only', instanceId: 'mock', database: 'postgres',
        }]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([connection]));
        localStorage.setItem('tuskbase.tabs.v1', JSON.stringify({ tabs: [savedTab], active: savedTab.id }));
    }, { connection, savedTab });
    await page.route('**/v2/**', async route => {
        const pathname = new URL(route.request().url()).pathname;
        let body;
        if (pathname.endsWith('/instances/list')) body = { instances: [{ id: 'mock', name: '模拟实例' }] };
        else if (pathname.endsWith('/schemas/list')) body = { schemas: [{ name: 'public' }] };
        else if (pathname.endsWith('/tables/list')) body = { tables: [{ schema: 'public', name: 'demo_rows', kind: 'table' }] };
        else if (pathname.endsWith('/columns/list')) body = { columns: [{ name: 'id', type: 'integer', nullable: false, primaryKey: true }] };
        else {
            requests.push(route.request().postDataJSON());
            body = { columns: [{ name: 'id', typeOid: 23 }], rows: [['1']], elapsedMs: 1, truncated: false };
        }
        await route.fulfill({ json: body });
    });
    await page.goto(base);
    await page.locator('[aria-label="查询结果内容"] tbody tr').waitFor();
    await page.getByLabel('查询名称', { exact: true }).fill('返回后仍保留');
    const queryCount = requests.length;
    await page.evaluate(() => window.openSqlHistory());
    await page.getByRole('heading', { name: 'SQL 执行记录', exact: true }).waitFor();
    const rows = page.locator('[aria-label="SQL 执行记录列表"] tbody tr');
    await rows.filter({ hasText: 'demo_rows' }).waitFor();
    assert.ok((await rows.first().innerText()).includes('成功'), '自动补载的SQL被记录');
    assert.equal(requests.length, queryCount, '进入记录页面不重新执行工作台查询');
    await page.evaluate(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', metaKey: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', metaKey: true, cancelable: true }));
    });
    assert.equal(requests.length, queryCount, '历史页快捷键不会运行隐藏的工作台SQL');
    assert.equal(await page.locator('[role="tab"]').count(), 1, '历史页快捷键不会关闭工作台Tab');
    assert.equal(await page.getByRole('navigation', { name: '页面导航' }).count(), 1, '页面有自绘导航栏');
    const navigation = await page.getByRole('navigation', { name: '页面导航' }).boundingBox();
    const backButton = await page.getByRole('button', { name: '返回工作台', exact: true }).boundingBox();
    assert.equal(navigation.height, 36, '导航栏采用匹配原生红绿灯区域的固定高度');
    const title = await page.getByRole('heading', { name: 'SQL 执行记录', exact: true }).boundingBox();
    assert.ok(Math.abs(backButton.y + backButton.height / 2 - navigation.y - navigation.height / 2) < 0.02, '返回按钮按完整导航栏高度严格垂直居中');
    assert.ok(Math.abs(title.y + title.height / 2 - navigation.y - navigation.height / 2) < 0.02, '标题按完整导航栏高度严格垂直居中');
    await rows.first().getByRole('button', { name: '复制 SQL', exact: true }).click();
    assert.ok((await page.evaluate(() => navigator.clipboard.readText())).includes('FROM "public"."demo_rows"'));

    // 通过真实存储接口补充旧记录，验证数据库、时间筛选与分页
    await page.evaluate(async modulePath => {
        const { saveSqlHistory, recordSqlExecution } = await import(modulePath);
        await saveSqlHistory({
            id: 'old-record', startedAt: Date.now() - 40 * 86400000, sql: 'SELECT historical_40_days', parameters: [],
            connectionId: 'old', connectionName: '旧连接', database: 'archive', source: 'raw', status: 'success', elapsedMs: 2,
        });
        await recordSqlExecution({ connectionId: 'mock', connectionName: '模拟连接', database: 'postgres', source: 'raw' },
            'SELECT $1', ['真实参数'], async () => ({ rows: [] }));
        try {
            await recordSqlExecution({ connectionId: 'mock', connectionName: '模拟连接', database: 'postgres', source: 'raw' },
                'SELECT failed_statement', [], async () => { throw new Error('模拟Proxy错误'); });
        } catch { /* 预期错误 */ }
        try {
            await recordSqlExecution({ connectionId: 'mock', connectionName: '模拟连接', database: 'postgres', source: 'raw' },
                'SELECT interrupted_statement', [], async () => { throw new DOMException('aborted', 'AbortError'); });
        } catch { /* 预期中止 */ }
    }, storeModule);
    await rows.filter({ hasText: 'historical_40_days' }).waitFor();
    assert.ok((await rows.filter({ hasText: 'failed_statement' }).innerText()).includes('失败'));
    assert.ok((await rows.filter({ hasText: 'interrupted_statement' }).innerText()).includes('结果未知'));
    const parameterRow = rows.filter({ hasText: 'SELECT $1' });
    await parameterRow.getByRole('button', { name: /查看 SQL/ }).click();
    await page.getByText('真实参数', { exact: false }).waitFor();
    await page.getByRole('combobox', { name: '筛选数据库' }).click();
    await page.getByRole('option', { name: '旧连接 / archive', exact: true }).click();
    await rows.filter({ hasText: 'historical_40_days' }).waitFor();
    await page.waitForFunction(() => document.querySelectorAll('[aria-label="SQL 执行记录列表"] tbody tr').length === 1);
    assert.equal(await rows.count(), 1, '按实际连接和数据库筛选');
    await page.getByRole('combobox', { name: '筛选时间' }).click();
    await page.getByRole('option', { name: '最近 7 天', exact: true }).click();
    await page.getByText('没有匹配的执行记录', { exact: true }).waitFor();
    await page.getByRole('combobox', { name: '筛选数据库' }).click();
    await page.getByRole('option', { name: '全部数据库', exact: true }).click();
    await rows.filter({ hasText: 'demo_rows' }).waitFor();
    assert.equal(await rows.filter({ hasText: 'historical_40_days' }).count(), 0, '时间筛选排除旧记录');
    await page.getByRole('button', { name: '返回工作台', exact: true }).click();
    await page.getByRole('tab', { name: 'demo_rows', exact: true }).waitFor();
    assert.equal(await page.getByLabel('查询名称', { exact: true }).inputValue(), '返回后仍保留', '返回保留编辑状态');
    assert.equal(requests.length, queryCount, '返回保留已有结果，不重查');
    await page.locator('[aria-label="查询结果内容"] tbody tr').click({ button: 'right' });
    await page.getByRole('menuitem', { name: '查看整行 JSON' }).click();
    await page.getByRole('dialog').waitFor();
    await page.evaluate(() => window.openSqlHistory());
    await page.getByRole('heading', { name: 'SQL 执行记录', exact: true }).waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0, '离开工作台关闭临时弹层，不阻挡记录页面');
    await page.reload();
    await rows.filter({ hasText: 'historical_40_days' }).waitFor();
    assert.ok(await rows.count() >= 5, '执行记录跨刷新保存');
    await page.evaluate(async modulePath => {
        const { saveSqlHistory } = await import(modulePath);
        for (let index = 0; index < 55; index++) await saveSqlHistory({
            id: `page-${index}`, startedAt: Date.now() + index, sql: `SELECT pagination_${index}`, parameters: [],
            connectionId: 'paging', connectionName: '分页连接', database: 'paging', source: 'raw', status: 'success',
        });
    }, storeModule);
    await page.getByRole('combobox', { name: '筛选数据库' }).click();
    await page.getByRole('option', { name: '分页连接 / paging', exact: true }).click();
    await rows.filter({ hasText: 'pagination_54' }).waitFor();
    assert.equal(await rows.count(), 50, '每页最多50条记录');
    await page.getByRole('button', { name: '下一页记录', exact: true }).click();
    await rows.filter({ hasText: 'pagination_0' }).waitFor();
    assert.equal(await rows.count(), 5, '分页展示剩余记录');
    await page.getByRole('button', { name: '上一页记录', exact: true }).click();
    await rows.filter({ hasText: 'pagination_54' }).waitFor();
    await page.getByRole('combobox', { name: '筛选数据库' }).click();
    await page.getByRole('option', { name: '全部数据库', exact: true }).click();
    await page.getByRole('textbox', { name: '搜索 SQL', exact: true }).fill('demo_rows');
    await rows.filter({ hasText: 'demo_rows' }).first().waitFor();
    await mkdir(new URL('../../../.agentism/work/files/', import.meta.url), { recursive: true });
    await page.screenshot({ path: new URL('../../../.agentism/work/files/sql-history.png', import.meta.url).pathname });
    assert.deepEqual(errors, [], '无页面运行错误');

    // 隔离Electron的appData，验证真正的主进程菜单与preload，不触碰用户开发数据
    const fixture = path.join(temporary, 'main.cjs');
    await writeFile(fixture, `const {app, BrowserWindow}=require('electron');
app.setPath('appData', ${JSON.stringify(temporary)});
app.on('browser-window-created', (_event, win) => win.hide());
const pg = require(require.resolve('pg', { paths: [${JSON.stringify(path.dirname(mainPath))}] }));
pg.Client = class {
    async connect() {}
    async end() {}
    async query() { return { rows: [['1']], fields: [{ name: 'id', dataTypeID: 23 }], rowCount: 1 }; }
};
require(${JSON.stringify(mainPath)});`);
    native = await electron.launch({ executablePath: require('electron'), args: [fixture], env: { ...process.env, VITE_DEV_SERVER_URL: base } });
    const nativePage = await native.firstWindow();
    const identity = await native.evaluate(({ app }) => ({ name: app.getName(), userData: app.getPath('userData') }));
    assert.deepEqual(identity, { name: 'Tuskbase Dev', userData: path.join(temporary, 'Tuskbase Dev') }, '真实Electron使用开发名称和独立目录');
    await nativePage.getByRole('button', { name: '设置', exact: true }).waitFor();
    assert.equal(await native.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getTitle()), 'Tuskbase Dev', '窗口标题与应用名称一致');
    await nativePage.evaluate(() => window.tuskbase.database.query({
        host: 'localhost', port: 5432, database: 'postgres', username: 'mock', password: 'native-secret', ssl: 'disable',
    }, 'SELECT $1 AS native_history', ['native-parameter'], true, {
        connectionId: 'native', connectionName: '原生直连模拟', database: 'postgres', source: 'raw',
    }));
    await native.evaluate(({ BrowserWindow, Menu }) => {
        const win = BrowserWindow.getAllWindows()[0];
        BrowserWindow.getFocusedWindow = () => win;
        const view = Menu.getApplicationMenu().items.find(item => item.label === '查看');
        const history = view.submenu.items.find(item => item.label === 'SQL 执行记录…');
        history.click();
    });
    await nativePage.getByRole('heading', { name: 'SQL 执行记录', exact: true }).waitFor();
    await nativePage.locator('[aria-label="SQL 执行记录列表"] tbody tr').filter({ hasText: 'native_history' }).waitFor();
    assert.equal(await nativePage.locator('[aria-label="SQL 执行记录列表"] tbody tr').count(), 3, '真实IPC完整记录BEGIN、查询与COMMIT');
    assert.ok(!(await nativePage.getByRole('main').innerText()).includes('native-secret'), '原生记录不含连接密码');
    await nativePage.getByRole('button', { name: '返回工作台', exact: true }).click();
    await nativePage.getByRole('button', { name: '设置', exact: true }).waitFor();
    console.log('SQL记录验证通过：直连实际SQL与事务、元数据、参数、成功/失败/未知、Proxy记录、持久化、数据库/时间筛选、分页、复制、自绘导航、返回保留工作台及Electron菜单');
} finally {
    await native?.close();
    await browser?.close();
    await server.close();
    await rm(temporary, { recursive: true, force: true });
}
