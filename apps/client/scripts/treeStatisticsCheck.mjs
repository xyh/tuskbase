import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { runDirect } = require('../src/main/database/direct.cjs');
const statsPath = '/@fs' + new URL('../src/renderer/api/statistics.ts', import.meta.url).pathname;
const orderPath = '/@fs' + new URL('../src/renderer/page/workbench/service/treeOrder.ts', import.meta.url).pathname;
const direct = { host: 'localhost', port: 5432, database: 'postgres', username: 'postgres', password: 'test-only', ssl: 'disable' };
const requests = [];
let live = false;
let fail = false;
let wait = 80;
let container;
let browser;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
try {
    await server.listen();
    const base = `http://127.0.0.1:${server.httpServer.address().port}/`;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('statisticsCheckQuery', async (config, sql, values, readOnly, history) => {
        requests.push({ sql, values, readOnly, history });
        if (live) return runDirect(config, 'query', { sql, values, readOnly, history });
        await delay(wait);
        if (fail) throw new Error('permission denied for relation');
        const stats = { tableCount: '2', estimatedRows: '1200', tableBytes: '81920', indexCount: '1', indexBytes: '16384',
            totalBytes: '98304', databaseBytes: '9000000', kind: values.length ? 'r' : undefined,
            indexes: [{ name: 'a_schema.apple_pkey', bytes: '16384' }] };
        return { columns: ['statistics'], rows: [[JSON.stringify(stats)]], elapsedMs: 1, truncated: false };
    });
    await page.addInitScript(({ direct }) => {
        window.tuskbase = { database: {
            query: (...args) => window.statisticsCheckQuery(...args),
            tables: async () => [
                { schema: 'z_schema', name: 'z_table', kind: 'table', estimatedRows: null },
                { schema: 'a_schema', name: 'zebra', kind: 'table', estimatedRows: 0 },
                { schema: 'a_schema', name: 'apple', kind: 'table', estimatedRows: 1200 },
            ], columns: async () => [], databases: async () => [{ name: 'alpha' }, { name: 'zulu' }], test: async () => true,
        } };
        if (localStorage.getItem('tree-stats-seeded')) return;
        localStorage.setItem('tree-stats-seeded', '1');
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify(['one', 'two'].map(id => ({ id, name: id, type: 'direct', direct }))));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([
            ['one', 'zulu'], ['one', 'alpha'], ['two', 'zulu'],
        ].map(value => encodeURIComponent(JSON.stringify(value)))));
    }, { direct });
    await page.goto(base);
    const tree = page.locator('#sidebar-tree');
    const first = tree.locator('[data-instance-id="one"]');
    await first.getByRole('button', { name: 'apple', exact: true }).first().waitFor();
    const labels = await first.getByRole('button').allTextContents();
    assert.ok(labels.indexOf('alpha') < labels.indexOf('zulu'), '数据库按名称排序，不按激活顺序');
    assert.ok(labels.indexOf('a_schema') < labels.indexOf('z_schema'), 'Schema按名称排序');
    const names = await first.getByRole('button').evaluateAll(elements => elements.map(element => element.getAttribute('aria-label')));
    assert.ok(names.indexOf('apple') < names.indexOf('zebra'), '表按名称排序');
    await first.getByRole('button', { name: 'alpha', exact: true }).hover();
    await delay(1600);
    assert.equal(requests.length, 0, '展开树与悬停均不发起统计查询');
    async function openStats(button, title) {
        const before = requests.length;
        await button.click({ button: 'right' });
        assert.equal(requests.length, before, '右键打开菜单不统计');
        await page.getByRole('menuitem', { name: '查看统计信息', exact: true }).click();
        return page.getByRole('dialog', { name: title, exact: true });
    }
    let modal = await openStats(first.getByRole('button', { name: 'alpha', exact: true }), '数据库统计');
    await modal.getByText('1,200', { exact: true }).waitFor();
    assert.equal(requests.length, 1);
    assert.ok(requests.every(item => item.readOnly && item.history.source === 'system'), '统计始终只读，记录为系统SQL');
    await modal.getByRole('button', { name: '关闭统计信息' }).click();
    modal = await openStats(first.getByRole('button', { name: 'alpha', exact: true }), '数据库统计');
    await modal.getByText('1,200', { exact: true }).waitFor();
    assert.equal(requests.length, 1, '60秒内复用缓存');
    wait = 500;
    await modal.getByRole('button', { name: '刷新', exact: true }).click();
    await modal.getByText('正在刷新统计…', { exact: true }).waitFor();
    assert.ok(await modal.getByText('1,200', { exact: true }).isVisible(), '刷新保留上次数据');
    await modal.getByRole('button', { name: '刷新', exact: true }).isEnabled().then(async enabled => {
        if (!enabled) await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(b => b.textContent === '刷新')?.disabled);
    });
    assert.equal(requests.length, 2, '手动刷新绕过缓存');
    await modal.getByRole('button', { name: '关闭统计信息' }).click();
    modal = await openStats(first.getByRole('button', { name: 'apple', exact: true }).first(), '表统计');
    await modal.getByText('1,200', { exact: true }).waitFor();
    assert.deepEqual(requests.at(-1).values, ['a_schema', 'apple'], '表名Schema通过参数传递');
    await modal.locator('summary').click();
    await modal.getByText('a_schema.apple_pkey', { exact: true }).waitFor();
    await mkdir('../../.agentism/work/files', { recursive: true });
    await page.screenshot({ path: '../../.agentism/work/files/statistics-check.png' });
    fail = true;
    await modal.getByRole('button', { name: '刷新', exact: true }).click();
    await modal.getByRole('alert').filter({ hasText: 'permission denied' }).waitFor();
    assert.ok(await modal.getByText('1,200', { exact: true }).isVisible(), '刷新失败保留旧数据并报告原因');
    fail = false;
    await page.keyboard.press('Escape');
    // 原生HTML拖拽与右键排序共用持久化规则。
    for (const id of ['one', 'two']) await tree.locator(`[data-instance-id="${id}"] button[draggable]`).click();
    const one = tree.locator('[data-instance-id="one"] button[draggable]');
    const two = tree.locator('[data-instance-id="two"] button[draggable]');
    await two.dragTo(one, { targetPosition: { x: 20, y: 2 } });
    assert.deepEqual(await tree.locator('[data-instance-id]').evaluateAll(nodes => nodes.map(node => node.dataset.instanceId)), ['two', 'one']);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tuskbase.connections.v1')).map(item => item.id)), ['two', 'one']);
    await page.reload();
    await tree.locator('[data-instance-id="two"]').waitFor();
    assert.deepEqual(await tree.locator('[data-instance-id]').evaluateAll(nodes => nodes.map(node => node.dataset.instanceId)), ['two', 'one'], '重载保留实例顺序');
    await tree.locator('[data-instance-id="two"] button[draggable]').click({ button: 'right' });
    await page.getByRole('menuitem', { name: '下移实例', exact: true }).click();
    assert.deepEqual(await tree.locator('[data-instance-id]').evaluateAll(nodes => nodes.map(node => node.dataset.instanceId)), ['one', 'two']);
    // 测试缓存过期、并发去重、对象区分和超大字节值格式化。
    await page.evaluate(async ({ statsPath, orderPath }) => {
        const { loadStatistics, formatBytes } = await import(statsPath);
        const { moveInstance } = await import(orderPath);
        const target = { connection: encodeURIComponent(JSON.stringify(['one', 'zulu'])), database: 'zulu' };
        await Promise.all([loadStatistics(target), loadStatistics(target)]);
        const original = Date.now;
        try { Date.now = () => original() + 61000; await loadStatistics(target); }
        finally { Date.now = original; }
        if (formatBytes('9007199254740993') !== '8.0 PiB') throw new Error('大数格式化错误');
        const items = [{ id: 'a' }, { id: 'b' }];
        if (moveInstance(items, 'missing', 'a', true) !== items) throw new Error('无效拖动必须忽略');
    }, { statsPath, orderPath });
    const previous = requests.length;
    await page.evaluate(async statsPath => {
        const { loadStatistics } = await import(statsPath);
        const target = { connection: encodeURIComponent(JSON.stringify(['one', 'alpha'])), database: 'alpha', table: { schema: 'public', name: 'quoted"table' } };
        await Promise.all([loadStatistics(target), loadStatistics(target)]);
    }, statsPath);
    assert.equal(requests.length, previous + 1, '相同对象并发统计合并为一次查询');
    assert.deepEqual(requests.at(-1).values, ['public', 'quoted"table']);
    // Proxy使用现有SQL接口及参数，不需要统计专用路由。
    await page.route('http://127.0.0.1:31999/**', async route => {
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: {
            'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization,content-type',
        } });
        const body = route.request().postDataJSON();
        assert.equal(new URL(route.request().url()).pathname, '/v2/queries/execute');
        assert.equal(body.readOnly, true);
        assert.deepEqual(body.params, [{ type: 'text', value: 'public' }, { type: 'text', value: 'quoted"table' }]);
        await route.fulfill({ json: { ok: true, data: { columns: [{ name: 'statistics' }], rows: [[{
            kind: 'v', estimatedRows: null, tableBytes: null, indexCount: null, indexBytes: null, totalBytes: null, indexes: [],
        }]], elapsedMs: 1, truncated: false } }, headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.evaluate(async statsPath => {
        const connections = JSON.parse(localStorage.getItem('tuskbase.connections.v1'));
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([...connections, {
            id: 'proxy', name: 'Proxy', type: 'proxy', url: 'http://127.0.0.1:31999', token: 'test-only', instanceId: 'pg', database: 'postgres',
        }]));
        const { loadStatistics } = await import(statsPath);
        const stats = await loadStatistics({ connection: encodeURIComponent(JSON.stringify(['proxy', 'postgres'])), database: 'postgres',
            table: { schema: 'public', name: 'quoted"table' } });
        if (stats.kind !== 'v' || stats.tableBytes !== null) throw new Error('普通视图统计错误');
    }, statsPath);

    if (process.env.TUSKBASE_STATISTICS_DB_TEST === '1') {
        container = execFileSync('docker', ['run', '--pull=never', '--rm', '-d', '--name', `tuskbase-stats-${randomUUID().slice(0, 8)}`,
            '-e', 'POSTGRES_PASSWORD=test-only', '-p', '127.0.0.1::5432', 'postgres:15-alpine'], { encoding: 'utf8' }).trim();
        const published = execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim();
        const config = { ...direct, host: '127.0.0.1', port: Number(published.split(':').at(-1)) };
        let ready = false;
        for (let attempt = 0; attempt < 60; attempt++) {
            try { await runDirect(config, 'test'); ready = true; break; } catch { await delay(250); }
        }
        assert.ok(ready, '隔离数据库启动成功');
        execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `
            CREATE TABLE "quoted""table" (id integer PRIMARY KEY, payload text);
            INSERT INTO "quoted""table" SELECT i, repeat('x', 1000) FROM generate_series(1, 10) i;
            ANALYZE "quoted""table";
            CREATE TABLE events (id integer PRIMARY KEY) PARTITION BY RANGE(id);
            CREATE TABLE events_low PARTITION OF events FOR VALUES FROM (0) TO (100);
            CREATE TABLE events_high PARTITION OF events FOR VALUES FROM (100) TO (200);
            INSERT INTO events SELECT generate_series(1, 150);
            ANALYZE events;
            CREATE VIEW visible_events AS SELECT * FROM events;
            CREATE MATERIALIZED VIEW stored_events AS SELECT * FROM events;
            ANALYZE stored_events;
            CREATE TABLE unknown_rows (id integer);
            CREATE ROLE reader LOGIN PASSWORD 'reader-only'; GRANT CONNECT ON DATABASE postgres TO reader;
        `]);
        live = true;
        const actual = await page.evaluate(async ({ statsPath, config }) => {
            const configs = JSON.parse(localStorage.getItem('tuskbase.connections.v1'));
            localStorage.setItem('tuskbase.connections.v1', JSON.stringify([...configs, { id: 'live', name: 'Live', type: 'direct', direct: config }]));
            const { loadStatistics } = await import(statsPath);
            const base = { connection: encodeURIComponent(JSON.stringify(['live', 'postgres'])), database: 'postgres' };
            return {
                db: await loadStatistics(base),
                regular: await loadStatistics({ ...base, table: { schema: 'public', name: 'quoted"table' } }),
                partition: await loadStatistics({ ...base, table: { schema: 'public', name: 'events' } }),
                view: await loadStatistics({ ...base, table: { schema: 'public', name: 'visible_events' } }),
                materialized: await loadStatistics({ ...base, table: { schema: 'public', name: 'stored_events' } }),
                unknown: await loadStatistics({ ...base, table: { schema: 'public', name: 'unknown_rows' } }),
            };
        }, { statsPath, config });
        assert.equal(actual.db.tableCount, '3', '父分区计一张表，不含视图物化视图');
        assert.equal(actual.db.estimatedRows, null, '存在未收集统计的表时，总估算行数未知');
        assert.equal(actual.regular.estimatedRows, '10');
        assert.equal(actual.partition.estimatedRows, '150');
        assert.equal(actual.partition.indexCount, '2');
        assert.equal(actual.partition.indexes.length, 2);
        assert.ok(BigInt(actual.partition.totalBytes) > 0n);
        assert.equal(BigInt(actual.partition.totalBytes), BigInt(actual.partition.tableBytes) + BigInt(actual.partition.indexBytes));
        assert.equal(actual.view.tableBytes, null);
        assert.equal(actual.materialized.estimatedRows, '150');
        assert.equal(actual.unknown.estimatedRows, null);
        const reader = await runDirect({ ...config, username: 'reader', password: 'reader-only' }, 'query', {
            sql: requests.find(item => item.sql.startsWith('WITH user_tables')).sql, values: [], readOnly: true,
        });
        assert.equal(JSON.parse(reader.rows[0][0]).tableCount, '3', '普通CONNECT账号可读取数据库统计');
        console.log('PostgreSQL 15 live statistics checks passed');
    }
    assert.deepEqual(errors, [], '浏览器无未捕获错误');
    console.log('Tree ordering, on-demand statistics, cache, refresh, direct and proxy checks passed');
} finally {
    if (container) execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    await browser?.close();
    await server.close();
}
