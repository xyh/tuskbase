import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const proxyProject = process.env.TUSKPROXY_PROJECT || fileURLToPath(new URL('../../../../tuskproxy/', import.meta.url));
await access(`${proxyProject}/package.json`);
const suffix = randomUUID().slice(0, 8);
const staffUuid = '0123456789abcdef0123456789abcdef';
const credential = `${staffUuid}:proxy-integration-test-only`;
let container;
let child;
let browser;
let vite;
let admin;
try {
    // 只操作本脚本创建的容器，使用回环随机端口，不读取用户连接配置。
    container = execFileSync('docker', ['run', '--pull=never', '--rm', '-d', '--name', `tuskbase-proxy-e2e-${suffix}`,
        '-e', 'POSTGRES_PASSWORD=proxy-integration-test-only', '-p', '127.0.0.1::5432', 'postgres:15-alpine'], { encoding: 'utf8' }).trim();
    const port = Number(execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim().split(':').at(-1));
    const databaseUrl = `postgresql://postgres:proxy-integration-test-only@127.0.0.1:${port}/postgres`;
    for (let attempt = 0; attempt < 60; attempt++) {
        const candidate = new pg.Client({ connectionString: databaseUrl });
        try { await candidate.connect(); admin = candidate; break; }
        catch { await candidate.end().catch(() => {}); await new Promise(resolve => setTimeout(resolve, 250)); }
    }
    assert.ok(admin, '独立PostgreSQL启动成功');
    execFileSync('npm', ['run', 'build'], { cwd: proxyProject, stdio: 'inherit' });
    execFileSync('npm', ['test'], {
        cwd: proxyProject, stdio: 'inherit', timeout: 90000,
        env: { ...process.env, TUSKPROXY_POSTGRES_URL: '', TUSKPROXY_POSTGRES_CONNECTIONS: '', TUSKPROXY_TEST_DATABASE_URL: databaseUrl },
    });
    const boot = `
        import { createServer } from 'node:http';
        import { once } from 'node:events';
        import { app } from './dist/cmd/api/app.js';
        import { closePools } from './dist/infra/postgres.js';
        const staff=createServer(async(req,res)=>{
            let input=''; for await(const chunk of req) input+=chunk;
            const body=JSON.parse(input||'{}');
            const valid=req.method==='POST' && req.url==='/api/int/staff_access_token/verify'
                && body.staffUuid==='${staffUuid}' && body.token==='proxy-integration-test-only';
            res.setHeader('Content-Type','application/json');
            res.end(JSON.stringify(valid
                ? {ok:true,data:{staff:{uuid:body.staffUuid,status:'enabled'}}}
                : {ok:false,error:{key:'invalid_request',message:'Invalid token'}}));
        });
        staff.listen(0,'127.0.0.1'); await once(staff,'listening');
        process.env.TUSKPROXY_STAFF_BASE_URL='http://127.0.0.1:'+staff.address().port;
        const server=app.listen(0,'127.0.0.1',()=>process.send({port:server.address().port}));
        process.on('SIGTERM',()=>server.close(()=>staff.close(()=>{void closePools().then(()=>process.exit(0));})));
    `;
    child = spawn(process.execPath, ['--input-type=module', '-e', boot], {
        cwd: proxyProject, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        env: { ...process.env, NODE_OPTIONS: '', NODE_ENV: 'test', TUSKPROXY_POSTGRES_URL: '',
            TUSKPROXY_POSTGRES_CONNECTIONS: JSON.stringify([{ id: 'managed', name: '集成测试实例', url: databaseUrl }]) },
    });
    const proxyPort = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('临时Proxy启动超时')), 10000);
        child.once('message', message => { clearTimeout(timer); resolve(message.port); });
        child.once('exit', code => { clearTimeout(timer); reject(new Error(`临时Proxy提前退出 ${code}`)); });
    });
    vite = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
    await vite.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    const creates = [];
    const deletes = [];
    const proxyRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (!path.startsWith('/v2/')) return;
        proxyRequests.push({ method: request.method(), path, body: request.postDataJSON() });
        if (path === '/v2/databases/create') creates.push(request.postDataJSON());
        if (path === '/v2/databases/delete') deletes.push(request.postDataJSON());
    });
    await page.addInitScript(({ proxyPort, credential }) => {
        const connection = { id: 'proxy-e2e', name: '集成测试代理', type: 'proxy', url: `http://127.0.0.1:${proxyPort}`,
            token: credential, instanceId: 'managed', database: 'postgres' };
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([connection]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([encodeURIComponent(JSON.stringify([connection.id, 'postgres']))]));
    }, { proxyPort, credential });
    await page.goto(`http://127.0.0.1:${vite.httpServer.address().port}/`);
    const node = page.getByRole('button', { name: /^集成测试代理/ });
    await node.getByText('集成测试实例', { exact: true }).waitFor();
    assert.equal(await node.getByText('集成测试代理', { exact: true }).count(), 1, '代理名为独立元素');
    assert.equal(await node.locator('span[aria-hidden="true"]').count(), 1, '实例名使用独立元素和CSS分隔');
    await node.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '管理实例', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '管理实例', exact: true });
    await dialog.getByRole('button', { name: '连接数据库 postgres', exact: true }).waitFor();
    assert.equal(await dialog.getByRole('alert').count(), 0, '真实Proxy元数据无只读错误');
    assert.equal(await dialog.getByRole('switch', { name: '写保护' }).getAttribute('aria-checked'), 'true');
    assert.ok(await dialog.getByRole('button', { name: '新建数据库', exact: true }).isDisabled());
    await dialog.getByRole('switch', { name: '写保护' }).click();
    assert.equal(await page.locator('#query-panel [role="switch"]').getAttribute('aria-checked'), 'false');
    await dialog.getByRole('button', { name: '新建数据库', exact: true }).click();
    const name = `Proxy_${suffix}_中文"`;
    await dialog.getByRole('textbox', { name: '数据库名称', exact: true }).fill(name);
    await dialog.getByRole('button', { name: '创建数据库', exact: true }).click();
    const connect = dialog.getByRole('button', { name: `连接数据库 ${name}`, exact: true });
    await connect.waitFor();
    assert.deepEqual(creates, [{ instanceId: 'managed', database: name }], '只发送一次协议2.0建库请求');
    assert.equal((await admin.query('SELECT datname FROM pg_database WHERE datname = $1', [name])).rowCount, 1, '真实数据库已创建');
    await connect.click();
    await dialog.getByRole('status').filter({ hasText: `已连接数据库“${name}”` }).waitFor();
    const historyPath = '/@fs' + fileURLToPath(new URL('../src/renderer/service/sqlHistory.ts', import.meta.url));
    const history = await page.evaluate(async ({ historyPath, name }) => {
        const { listSqlHistory } = await import(historyPath);
        return (await listSqlHistory({ search: name })).rows;
    }, { historyPath, name });
    assert.equal(history[0].sql, `CREATE DATABASE ${pg.escapeIdentifier(name)}`);
    assert.equal(history[0].status, 'success');
    assert.equal(history[0].source, 'management');
    await mkdir(new URL('../../../.agentism/work/files/', import.meta.url), { recursive: true });
    await page.screenshot({ path: fileURLToPath(new URL('../../../.agentism/work/files/proxy-integration.png', import.meta.url)) });
    // 在真实数据库表上打开Tab，删除成功后清理对应连接和Tab。
    await admin.query('SELECT 1');
    const target = { ...admin.connectionParameters, database: name, user: 'postgres', password: 'proxy-integration-test-only' };
    const fixture = new pg.Client(target);
    await fixture.connect(); await fixture.query('CREATE TABLE public.delete_fixture (id integer)'); await fixture.end();
    await dialog.getByRole('button', { name: '关闭实例管理' }).click();
    await page.getByRole('button', { name, exact: true }).waitFor();
    await page.getByRole('button', { name: '断开 集成测试代理 / ' + name, exact: true }).click();
    // 重新连接加载新建的测试表目录。
    await node.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '管理实例', exact: true }).click();
    await dialog.getByRole('button', { name: '连接数据库 ' + name, exact: true }).click();
    await dialog.getByRole('status').filter({ hasText: '已连接数据库“' + name + '”' }).waitFor();
    await dialog.getByRole('button', { name: '关闭实例管理' }).click();
    await page.getByRole('button', { name: 'delete_fixture', exact: true }).click();
    await page.getByRole('tab', { name: 'delete_fixture', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"]')?.textContent.includes('查询成功，没有匹配的数据'));
    await node.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '管理实例', exact: true }).click();
    await dialog.getByRole('button', { name: '数据库操作 ' + name, exact: true }).click();
    await page.getByRole('menuitem', { name: '删除数据库', exact: true }).click();
    const first = page.getByRole('dialog', { name: '确认删除数据库', exact: true });
    assert.equal(deletes.length, 0);
    await first.getByRole('button', { name: '继续删除', exact: true }).click();
    const second = page.getByRole('dialog', { name: '输入删除确认', exact: true });
    const confirmInput = second.getByRole('textbox', { name: '确认短语', exact: true });
    await confirmInput.fill('DELETE ' + name);
    assert.ok(await second.getByRole('button', { name: '删除数据库', exact: true }).isDisabled());
    assert.equal(deletes.length, 0);
    await confirmInput.fill('delete ' + name);
    await second.getByRole('button', { name: '删除数据库', exact: true }).click();
    await dialog.getByRole('status').filter({ hasText: '已删除数据库“' + name + '”' }).waitFor();
    await dialog.getByRole('button', { name: '连接数据库 ' + name, exact: true }).waitFor({ state: 'hidden' });
    assert.deepEqual(deletes, [{ instanceId: 'managed', database: name }]);
    assert.equal((await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])).rowCount, 0);
    assert.equal(await page.getByRole('tab', { name: 'delete_fixture', exact: true, includeHidden: true }).count(), 0);
    assert.ok(!(await page.evaluate(() => localStorage.getItem('tuskbase.active-connections.v1'))).includes(encodeURIComponent(name)));
    const dropHistory = await page.evaluate(async ({ historyPath, name }) => {
        const { listSqlHistory } = await import(historyPath);
        return (await listSqlHistory({ search: 'DROP DATABASE' })).rows.find(item => item.sql.includes(name.replaceAll('"', '""')));
    }, { historyPath, name });
    assert.equal(dropHistory.sql, 'DROP DATABASE ' + pg.escapeIdentifier(name));
    assert.equal(dropHistory.status, 'success');
    assert.equal(dropHistory.source, 'management');
    assert.ok(proxyRequests.every(request => request.method === 'POST'));
    assert.ok(proxyRequests.filter(request => request.path !== '/v2/queries/execute').every(request => !('readOnly' in request.body) && !('confirmation' in request.body)));
    assert.deepEqual(errors, []);
    console.log('真实全链路通过：Client → tuskproxy 2.0（模拟Staff认证）→ 临时PostgreSQL；独立实例名、共享写保护、建删库、两步确认、外部会话保护、刷新、连接及Tab清理、实际SQL记录');
} finally {
    await browser?.close();
    await vite?.close();
    if (child && child.exitCode === null && child.signalCode === null) {
        const exited = new Promise(resolve => child.once('exit', resolve));
        child.kill('SIGTERM');
        const stopped = await Promise.race([exited.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 5000))]);
        if (!stopped) { child.kill('SIGKILL'); await exited; }
    }
    await admin?.end();
    if (container) execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
}
