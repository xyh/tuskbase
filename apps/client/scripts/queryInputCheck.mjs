import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const renderCounts = { result: 0, editor: 0, workbench: 0 };
const server = await createServer({
    plugins: [{
        name: 'input-render-counter', enforce: 'pre',
        transform(code, id) {
            const name = id.endsWith('/ResultTable.tsx') ? 'result' : id.endsWith('/CodeEditor.tsx') ? 'editor'
                : id.endsWith('/WorkbenchPage.tsx') ? 'workbench' : '';
            if (!name) return;
            const start = name === 'workbench' ? 'export function WorkbenchPage({ active = true }: { active?: boolean }) {' : name === 'result'
                ? 'function ResultTable({ result, offset }: ResultTableProps) {'
                : 'function CodeEditor({\n    value, language, readOnly = false, wrap = false, label, placeholder, onChange, overlay, '
                + 'onInspectString, inspectedString, compact = false,\n}: CodeEditorProps) {';
            assert.ok(code.includes(start), `Instrument ${name}`);
            return code.replace(start, start + `\nglobalThis.__inputRenderCounts.${name}++;`);
        },
    }],
    server: { host: '127.0.0.1', port: 0, open: false },
});
let browser;
try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(20000);
    await page.addInitScript(({ renderCounts }) => {
        globalThis.__inputRenderCounts = renderCounts;
        globalThis.__inputQueries = [];
        const connection = encodeURIComponent(JSON.stringify(['input', 'postgres']));
        const builder = { schema: 'public', table: 'people', columns: [], where: { id: 'root', type: 'group', logic: 'AND', children: [
            { id: 'age', type: 'condition', column: 'age', operator: 'eq', valueType: 'number', value: '', valueTo: '' },
        ] }, orderBy: '', direction: 'ASC', limit: 50, offset: 0 };
        const direct = { host: 'localhost', port: 5432, database: 'postgres', username: 'postgres', password: 'test-only', ssl: 'disable' };
        const result = { columns: Array.from({ length: 16 }, (_, i) => `column_${i}`),
            rows: Array.from({ length: 50 }, (_, row) => Array.from({ length: 16 }, (_, col) => `value_${row}_${col}`)),
            elapsedMs: 1, truncated: false };
        window.tuskbase = { database: {
            query: async (_config, sql, values) => { globalThis.__inputQueries.push({ sql, values }); return result; },
            tables: async () => Array.from({ length: 200 }, (_, i) => ({ schema: 'public', name: i ? `table_${i}` : 'people', kind: 'table', estimatedRows: 50 })),
            columns: async () => [{ name: 'age', type: 'integer', primary: false, nullable: false }],
            databases: async () => [{ name: 'postgres' }], test: async () => true,
        } };
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id: 'input', name: 'Input test', type: 'direct', direct }]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([connection]));
        localStorage.setItem('tuskbase.tabs.v1', JSON.stringify({ tabs: [{ id: 'people', connection, builder, mode: 'builder', sql: '' }], active: 'people' }));
    }, { renderCounts });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    await page.locator('[aria-label="查询结果内容"] tbody tr').first().waitFor();
    const input = page.getByRole('textbox', { name: '条件 1 值', exact: true });
    await input.waitFor();
    await page.waitForTimeout(1000);
    const before = await page.evaluate(() => ({ ...globalThis.__inputRenderCounts }));
    const samples = await input.evaluate(async element => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        const times = [];
        for (const value of ['1', '12', '123', '1234', '12345']) {
            const started = performance.now();
            set.call(element, value);
            element.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            times.push(performance.now() - started);
        }
        return times;
    });
    const during = await page.evaluate(() => ({ ...globalThis.__inputRenderCounts }));
    assert.equal(during.workbench, before.workbench, '连续输入只更新本地回显，不逐字渲染工作台');
    const processing = page.getByRole('status', { name: '条件 1 值处理中', exact: true });
    assert.ok(await processing.isVisible(), '本地值与实际查询状态不一致时显示浅色loading');
    const inside = await processing.evaluate(icon => {
        const input = icon.parentElement.querySelector('input');
        const a = icon.getBoundingClientRect(); const b = input.getBoundingClientRect();
        return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
    });
    assert.ok(inside, 'loading必须在值输入框边界内，不占据省略号外侧位置');
    await processing.waitFor({ state: 'hidden' });
    const after = await page.evaluate(() => ({ ...globalThis.__inputRenderCounts }));
    console.log(JSON.stringify({ fixture: '50 rows × 16 columns, 200 tree tables', samples: samples.map(Math.round),
        resultRenders: after.result - before.result, editorRenders: after.editor - before.editor }));
    assert.equal(await input.inputValue(), '12345', '后台更新不覆盖最新回显');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('tuskbase.tabs.v1')).tabs[0].builder.where.children[0].value === '12345');
    // 不离开输入框就执行快捷键，也必须拿到尚未后台同步的最新值。
    await input.fill('98765');
    await page.keyboard.press('Meta+Shift+r');
    await page.waitForFunction(() => globalThis.__inputQueries.at(-1).values[0] === '98765');
    assert.equal(await input.inputValue(), '98765');
    await processing.waitFor({ state: 'hidden' });
    // 新一轮快速输入不能被上一轮的同步结果回滚。
    await input.fill('6'); await input.fill('65'); await input.fill('654321');
    await processing.waitFor({ state: 'hidden' });
    assert.equal(await input.inputValue(), '654321');
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('tuskbase.tabs.v1')).tabs[0].builder.where.children[0].value === '654321');
    console.log('Local echo, pending indicator, background sync and immediate execution checks passed');
    if (process.env.TUSKBASE_INPUT_PROFILE_ONLY !== '1') {
        assert.equal(after.result, before.result, '编辑条件不得重新渲染结果表');
        assert.ok(Math.max(...samples) < 150, '输入到下一帧应小于150ms，不能等待重渲染整张数据表');
    }
} finally {
    await browser?.close();
    await server.close();
}
