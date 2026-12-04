import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { runDirect } = require('../src/main/database/direct.cjs');
const modulePath = '/@fs' + new URL('../src/renderer/page/workbench/service/query.ts', import.meta.url).pathname;
const treePath = '/@fs' + new URL('../src/renderer/page/workbench/service/filterTree.ts', import.meta.url).pathname;
const apiPath = '/@fs' + new URL('../src/renderer/api/request.ts', import.meta.url).pathname;
const direct = { host: 'localhost', port: 5432, database: 'postgres', username: 'postgres', password: 'test-only', ssl: 'disable' };
const columns = [
    { name: 'name', type: 'text', nullable: false, primary: false },
    { name: 'age', type: 'integer', nullable: false, primary: false },
    { name: 'enabled', type: 'boolean', nullable: false, primary: false },
    { name: 'payload', type: 'jsonb', nullable: true, primary: false },
    ...Array.from({ length: 40 }, (_, index) => ({ name: `extra_field_${index}`, type: 'text', nullable: true, primary: false })),
];
const requests = [];
let live = false;
let browser;
let container;
const server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } });
try {
    await server.listen();
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('builderCheckQuery', async (config, sql, values, readOnly, history) => {
        requests.push({ sql, values, readOnly, history });
        if (live) return runDirect(config, 'query', { sql, values, readOnly, history });
        return { columns: ['name'], rows: [['Alice']], elapsedMs: 1, truncated: false };
    });
    await page.addInitScript(({ direct, columns }) => {
        window.tuskbase = { database: {
            query: (...args) => window.builderCheckQuery(...args),
            tables: async () => [{ schema: 'public', name: 'people', kind: 'table', estimatedRows: 3 }],
            columns: async () => columns, databases: async () => [{ name: 'postgres' }], test: async () => true,
        } };
        const original = DataTransfer.prototype.setDragImage;
        DataTransfer.prototype.setDragImage = function recordDragImage(image, x, y) {
            window.__filterDragImage = {
                width: image.getBoundingClientRect().width, height: image.getBoundingClientRect().height,
                fields: image.querySelectorAll('[aria-label$=" 字段"]').length,
                groups: image.querySelectorAll('[data-filter-group]').length + Number(image.matches('[data-filter-group]')),
                opacity: getComputedStyle(image).opacity, x, y,
            };
            return original.call(this, image, x, y);
        };
        if (localStorage.getItem('query-builder-seeded')) return;
        localStorage.setItem('query-builder-seeded', '1');
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id: 'direct', name: 'Builder Test', type: 'direct', direct }]));
        localStorage.setItem('tuskbase.active-connections.v1', JSON.stringify([encodeURIComponent(JSON.stringify(['direct', 'postgres']))]));
    }, { direct, columns });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`);
    const compilerChecks = await page.evaluate(async ({ modulePath, treePath }) => {
        const { compileBuilder, parseBuilder, validateValue } = await import(modulePath);
        const { moveFilterNode, newCondition, inferValueType, fieldFilterOptions } = await import(treePath);
        let id = 0;
        const condition = (column, operator, value, valueType = 'text', valueTo = '') => ({
            id: `c${++id}`, type: 'condition', column, operator, valueType, value, valueTo,
        });
        const group = (logic, children) => ({ id: `g${++id}`, type: 'group', logic, children });
        const query = where => ({ schema: 'public', table: 'people', columns: [], where, orderBy: 'name', direction: 'ASC', limit: 50, offset: 0 });
        const ensure = (test, message) => { if (!test) throw new Error(message); };
        const rejects = action => { try { action(); } catch { return; } throw new Error('Expected validation error'); };
        const nested = query(group('AND', [condition('age', 'gte', '18', 'number'), group('OR', [
            condition('enabled', 'eq', 'true', 'boolean'), condition('name', 'eq', 'O\'Reilly\nvalue'),
        ])]));
        const compiled = compileBuilder(nested);
        ensure(compiled.text.includes('("age" >= $1::numeric AND ("enabled" = $2::boolean OR "name" = $3::text))'), '嵌套组括号或参数顺序错误');
        ensure(JSON.stringify(compiled.values) === JSON.stringify(['18', 'true', 'O\'Reilly\nvalue']), '参数必须保留换行和引号');
        const count = compileBuilder(nested, undefined, false, true);
        ensure(count.text.startsWith('SELECT COUNT(*)') && !/LIMIT|ORDER BY/.test(count.text), '计数复用条件树但移除排序分页');
        const injection = query(group('AND', [condition('name', 'eq', 'x\'); DROP TABLE people; --\\\nvalue')]));
        ensure(!compileBuilder(injection).text.includes('DROP TABLE'), '值不能拼接到SQL');
        ensure(compileBuilder(injection, undefined, true).text.includes('x\'\'); DROP TABLE'), 'Raw SQL字面量应转义');
        const quoted = query(group('AND', [condition('odd"column', 'eq', 'a')]));
        ensure(compileBuilder(quoted).text.includes('"odd""column"'), '标识符必须转义');
        ensure(!compileBuilder(quoted, ['name']).text.includes('WHERE'), '不存在的筛选字段忽略');
        const empty = query(group('OR', [group('AND', [])]));
        ensure(!compileBuilder(empty).text.includes('WHERE'), '空组不能生成无效SQL');
        const wildcard = compileBuilder(query(group('AND', [condition('name', 'contains', 'a%_\\')])));
        ensure(wildcard.values[0] === '%a\\%\\_\\\\%', 'LIKE特殊字符必须转义');
        const huge = compileBuilder(query(group('AND', [condition('age', 'in', '9007199254740993\n2', 'number')])));
        ensure(huge.values[0] === '9007199254740993', '大数不能先转换为JS Number');
        for (const [type, value] of [['number', 'NaN'], ['number', 'Infinity'], ['boolean', 'yes'], ['date', '2026-02-30'],
            ['timestamp', '2026-01-01 25:00'], ['uuid', 'oops'], ['json', '{bad}']]) {
            ensure(Boolean(validateValue(value, type)), `${type}非法输入未拒绝`);
        }
        ensure(!validateValue('2026-01-01 12:00:00+08:00', 'timestamptz'), '合法时区时间不能拒绝');
        const partial = query(group('AND', [condition('age', 'eq', 'NaN', 'number'), group('OR', [
            condition('payload', 'eq', '{bad}', 'json'), condition('name', 'eq', 'Alice'),
        ]), condition('age', 'eq', '21', 'number')]));
        const partialSql = compileBuilder(partial);
        ensure(JSON.stringify(partialSql.values) === JSON.stringify(['Alice', '21']), '无效条件不能占用参数编号');
        ensure(partialSql.text.includes('$1::text') && partialSql.text.includes('$2::numeric') && !partialSql.text.includes('$3'), '有效参数编号连续');
        for (const filter of [condition('age', 'eq', '', 'number'), condition('payload', 'eq', '{bad}', 'json'),
            condition('name', 'eq', ''), condition('name', 'contains', ''), condition('age', 'between', '18', 'number', ''),
            condition('age', 'in', '18\nNaN', 'number'), condition('', 'eq', 'value')]) {
            const ignored = query(group('OR', [group('AND', [filter])]));
            const result = compileBuilder(ignored);
            ensure(!result.text.includes('WHERE') && result.values.length === 0, '无效条件及空分组应整体忽略');
            ensure(!compileBuilder(ignored, undefined, true).text.includes('WHERE'), 'Raw SQL必须使用相同忽略规则');
            ensure(!compileBuilder(ignored, undefined, false, true).text.includes('WHERE'), '计数必须使用相同忽略规则');
        }
        ensure(inferValueType('timestamp with time zone') === 'timestamptz' && inferValueType('integer[]') === 'auto', '字段类型推断错误');
        ensure(newCondition('enabled', 'boolean').value === 'true', '布尔条件提供可用默认值');
        for (const [type, valueType] of [['text', 'text'], ['integer', 'number'], ['double precision', 'number'], ['boolean', 'boolean'],
            ['date', 'date'], ['timestamp without time zone', 'timestamp'], ['timestamp with time zone', 'timestamptz'],
            ['uuid', 'uuid'], ['jsonb', 'json'], ['json', 'json'], ['integer[]', 'auto'], ['custom_enum', 'auto']]) {
            const options = fieldFilterOptions(type);
            ensure(JSON.stringify(options.valueTypes) === JSON.stringify([valueType]), '值类型必须匹配字段 ' + type);
            ensure(options.operators.includes('contains') === (valueType === 'text'), '仅文本字段提供文本匹配 ' + type);
            ensure(options.operators.includes('between') === ['text', 'number', 'date', 'timestamp', 'timestamptz'].includes(valueType),
                '仅有序字段提供范围操作 ' + type);
        }
        rejects(() => parseBuilder({ ...nested, where: undefined, filters: [], logic: 'AND' }));
        const duplicate = structuredClone(nested); duplicate.where.children[0].id = duplicate.where.id;
        rejects(() => parseBuilder(duplicate));
        const many = query(group('AND', Array.from({ length: 50 }, () => condition('name', 'eq', 'a'))));
        rejects(() => parseBuilder(many));
        const threeLevels = group('AND', [group('OR', [group('AND', [condition('name', 'eq', 'a')])])]);
        parseBuilder(query(threeLevels));
        rejects(() => parseBuilder(query(group('AND', [threeLevels]))));
        const fourEmptyLevels = group('AND', [group('AND', [group('AND', [group('AND', [])])])]);
        rejects(() => parseBuilder(query(fourEmptyLevels)));
        let deep = group('AND', [condition('name', 'eq', 'a')]);
        for (let i = 0; i < 6; i++) deep = group('AND', [deep]);
        rejects(() => parseBuilder(query(deep)));
        const a = condition('name', 'eq', 'a'); const b = condition('name', 'eq', 'b'); const child = group('OR', [b]);
        const root = group('AND', [a, child]);
        ensure(moveFilterNode(root, a.id, root.id, child.id) === root, '拖到紧邻下一项之前属于原地不动');
        ensure(moveFilterNode(root, child.id, root.id) === root, '最后一项拖到组末属于原地不动');
        ensure(moveFilterNode(root, a.id, root.id) !== root, '非末项拖到组末仍能排序');
        const moved = moveFilterNode(root, a.id, child.id, b.id);
        ensure(moved.children.length === 1 && moved.children[0].children[0].id === a.id, '跨组拖动不能复制或丢失条件');
        ensure(root.children.length === 2, '拖动不能修改原树');
        ensure(moveFilterNode(root, child.id, child.id) === root, '禁止组拖入自身');
        ensure(moveFilterNode(root, root.id, child.id) === root, '禁止移动根组');
        const inner = group('OR', []); const outer = group('AND', [inner]); const cycle = group('AND', [outer]);
        ensure(moveFilterNode(cycle, outer.id, inner.id) === cycle, '禁止组拖入自身的子组');
        let chain = group('AND', []); const deepest = chain.id;
        for (let i = 0; i < 1; i++) chain = group('AND', [chain]);
        const separate = group('OR', [condition('name', 'eq', 'a')]);
        const depthRoot = group('AND', [chain, separate]);
        parseBuilder(query(depthRoot));
        ensure(moveFilterNode(depthRoot, separate.id, deepest) === depthRoot, '跨组移动不能超出深度上限');
        const cases = {
            nested, injection,
            invalidMixed: query(group('AND', [condition('age', 'eq', 'NaN', 'number'), condition('name', 'eq', 'Alice')])),
            invalidGroup: query(group('OR', [group('AND', [condition('age', 'eq', '', 'number')]), condition('name', 'eq', 'Bob')])),
            allInvalid: query(group('AND', [condition('payload', 'eq', '{bad}', 'json'), condition('age', 'between', '18', 'number', '')])),
            in: query(group('AND', [condition('age', 'in', '18\n21', 'number')])),
            notIn: query(group('AND', [condition('age', 'notIn', '18\n21', 'number')])),
            between: query(group('AND', [condition('age', 'between', '18', 'number', '21')])),
            betweenOpen: query(group('AND', [condition('age', 'betweenOpen', '18', 'number', '21')])),
            betweenLeftOpen: query(group('AND', [condition('age', 'betweenLeftOpen', '18', 'number', '21')])),
            betweenRightOpen: query(group('AND', [condition('age', 'betweenRightOpen', '18', 'number', '21')])),
            contains: query(group('AND', [condition('name', 'contains', '%_')])),
            notContains: query(group('AND', [condition('name', 'notContains', '%_')])),
            startsWith: query(group('AND', [condition('name', 'startsWith', 'Al')])),
            endsWith: query(group('AND', [condition('name', 'endsWith', 'ce')])),
            json: query(group('AND', [condition('payload', 'eq', '{"key":1}', 'json')])),
            isNull: query(group('AND', [condition('payload', 'isNull', '', 'json')])),
            notNull: query(group('AND', [condition('payload', 'notNull', '', 'json')])),
        };
        const typed = (column, value, valueType) => ({ ...query(group('AND', [condition(column, 'eq', value, valueType)])),
            table: 'typed_values', columns: ['word'], orderBy: 'word' });
        Object.assign(cases, {
            numeric: typed('huge', '9007199254740993.123456789', 'number'),
            date: typed('day', '2026-01-01', 'date'),
            timestamp: typed('happened', '2026-01-01 12:00:00', 'timestamp'),
            timestamptz: typed('zoned', '2026-01-01 12:00:00+08:00', 'timestamptz'),
            uuid: typed('guid', '12345678-1234-1234-1234-123456789abc', 'uuid'),
            legacyJson: typed('legacy_json', '{"key":1}', 'json'),
        });
        const output = Object.fromEntries(Object.entries(cases).map(([name, q]) => [name, {
            parameterized: compileBuilder(q), inline: compileBuilder(q, undefined, true), count: compileBuilder(q, undefined, false, true), query: q,
        }]));
        return output;
    }, { modulePath, treePath });

    await page.getByRole('button', { name: 'people', exact: true }).dblclick();
    const settings = page.locator('#query-panel');
    const filters = settings.locator('[data-filter-group]').first();
    assert.equal(await settings.getByRole('button', { name: '清空', exact: true }).count(), 0, '不提供清空功能');
    assert.equal(await settings.getByRole('combobox', { name: '条件关系', exact: true }).innerText(), 'AND');
    async function removeFilters() {
        const nodes = filters.locator(':scope > div > [data-filter-node]');
        while (await nodes.count()) await nodes.first().getByRole('button', { name: /^删除/ }).first().click();
    }
    await settings.getByRole('button', { name: '添加条件', exact: true }).click();
    async function select(name, option) {
        await settings.getByRole('combobox', { name, exact: true }).click();
        await page.getByRole('option', { name: option, exact: true }).click();
    }
    const fieldSelector = settings.getByRole('combobox', { name: '条件 1 字段', exact: true });
    await fieldSelector.click();
    const fieldList = page.getByRole('listbox');
    assert.equal(await page.getByRole('option', { name: 'age', exact: true }).getAttribute('aria-description'), 'integer');
    const scrollMetrics = await fieldList.evaluate(element => ({
        height: element.clientHeight, contentHeight: element.scrollHeight, scrollbar: getComputedStyle(element).scrollbarWidth,
    }));
    assert.ok(scrollMetrics.contentHeight > scrollMetrics.height, '长字段列表在ScrollArea视口内滚动');
    assert.equal(scrollMetrics.scrollbar, 'none', '隐藏系统原生滚动条');
    assert.equal(await fieldList.locator('..').locator('.scroll-area-scrollbar').count(), 1, '使用标准ScrollArea滚动条');
    await fieldList.hover();
    await page.mouse.wheel(0, 500);
    await page.waitForFunction(() => document.querySelector('[role="listbox"]')?.scrollTop > 0);
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.activeElement?.textContent.includes('extra_field_39'));
    const lastOption = await page.getByRole('option', { name: 'extra_field_39', exact: true }).boundingBox();
    const listBounds = await fieldList.boundingBox();
    assert.ok(lastOption.y >= listBounds.y && lastOption.y + lastOption.height <= listBounds.y + listBounds.height + 1,
        '键盘End会把末项滚动到视口内');
    await page.keyboard.press('Escape');
    await fieldList.waitFor({ state: 'hidden' });
    await select('条件 1 字段', 'age');
    assert.equal(await fieldSelector.getAttribute('aria-description'), 'integer');
    assert.equal(await fieldSelector.locator('[title="integer"]').count(), 1, '选中字段展示类型标签');
    async function choiceLabels(name) {
        await settings.getByRole('combobox', { name, exact: true }).click();
        await page.getByRole('option').first().waitFor();
        const labels = await page.getByRole('option').allTextContents();
        await page.keyboard.press('Escape');
        await page.getByRole('listbox').waitFor({ state: 'hidden' });
        return labels;
    }
    assert.deepEqual(await choiceLabels('条件 1 值类型'), ['数字']);
    const numericOperators = await choiceLabels('条件 1 运算符');
    assert.ok(numericOperators.includes('>') && numericOperators.includes('区间 [a, b]') && !numericOperators.includes('包含'));
    await select('条件 1 运算符', '>');
    await select('条件 1 字段', 'enabled');
    assert.equal(await settings.getByRole('combobox', { name: '条件 1 运算符', exact: true }).innerText(), '等于',
        '切换字段时把不适用操作符重置为等于');
    assert.deepEqual(await choiceLabels('条件 1 值类型'), ['布尔']);
    assert.deepEqual(await choiceLabels('条件 1 值'), ['true', 'false']);
    assert.ok(!(await choiceLabels('条件 1 运算符')).includes('>'));
    await select('条件 1 字段', 'payload');
    assert.deepEqual(await choiceLabels('条件 1 值类型'), ['JSON']);
    assert.ok(!(await choiceLabels('条件 1 运算符')).includes('区间 [a, b]'));
    await select('条件 1 字段', 'name');
    assert.deepEqual(await choiceLabels('条件 1 值类型'), ['文本']);
    await select('条件 1 运算符', '包含');
    await select('条件 1 字段', 'age');
    assert.equal(await settings.getByRole('combobox', { name: '条件 1 运算符', exact: true }).innerText(), '等于');
    assert.equal(await settings.getByRole('combobox', { name: '条件 1 值类型', exact: true }).innerText(), '数字');
    const run = settings.getByRole('button', { name: /^应用并运行/ });
    async function checkValueTone(control, red) {
        await page.waitForFunction(({ element, red }) => {
            const [r, g, b] = getComputedStyle(element).backgroundColor.match(/\d+/g).map(Number);
            return (r > g + 10 && r > b + 10) === red;
        }, { element: await control.elementHandle(), red });
    }
    await settings.getByRole('textbox', { name: '条件 1 值', exact: true }).fill('NaN');
    const numberInput = settings.getByRole('textbox', { name: '条件 1 值', exact: true });
    await checkValueTone(numberInput, false);
    assert.ok(await run.isEnabled(), '无效条件忽略，不阻止其他查询执行');
    assert.equal(await settings.getByText('请输入有效数字', { exact: true }).count(), 0, '不显示输入错误红字');
    await run.click(); await page.waitForTimeout(100);
    assert.ok(!requests.at(-1).sql.includes('WHERE'), '无效条件不组装到SQL');
    assert.deepEqual(requests.at(-1).values, []);
    assert.equal(await numberInput.getAttribute('aria-invalid'), 'true', '失焦后标记格式错误');
    await checkValueTone(numberInput, true);
    await page.screenshot({ path: '../../.agentism/work/files/query-builder-invalid-number.png' });
    await numberInput.focus();
    await checkValueTone(numberInput, false);
    await numberInput.fill('');
    await run.click();
    assert.equal(await numberInput.getAttribute('aria-invalid'), null, '未填写不显示红色错误状态');
    await checkValueTone(numberInput, false);
    await settings.getByRole('textbox', { name: '条件 1 值', exact: true }).fill('18');
    await select('条件 1 运算符', '≥');
    assert.equal(await numberInput.getAttribute('aria-invalid'), null, '改为有效数字后恢复正常');
    await checkValueTone(numberInput, false);
    await settings.getByRole('button', { name: '添加分组', exact: true }).click();
    await select('分组 2 关系', 'OR');
    await settings.getByRole('button', { name: '分组 2 添加条件', exact: true }).click();
    await settings.getByRole('textbox', { name: '条件 2.1 值', exact: true }).fill('Alice');
    await settings.getByRole('button', { name: '分组 2 添加条件', exact: true }).click();
    await select('条件 2.2 字段', 'enabled');
    assert.equal(await settings.getByRole('combobox', { name: '条件 2.2 值类型', exact: true }).innerText(), '布尔');
    await settings.getByRole('button', { name: '条件 2.1 值多行编辑', exact: true }).click();
    const editor = page.getByRole('dialog', { name: '多行文本编辑', exact: true });
    const multiline = 'Alice\nO\'Reilly\\text';
    await editor.getByRole('textbox', { name: '多行值' }).fill(multiline);
    await editor.getByRole('button', { name: '应用', exact: true }).click();
    await settings.getByRole('button', { name: '条件 2.1 值多行编辑', exact: true }).click();
    assert.equal(await editor.getByRole('textbox', { name: '多行值' }).inputValue(), multiline);
    await editor.getByRole('textbox', { name: '多行值' }).fill('discarded');
    await editor.getByRole('button', { name: '取消', exact: true }).click();
    await run.click();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"]'));
    await page.waitForTimeout(100);
    assert.ok(requests.at(-1).sql.includes(' AND ('));
    assert.deepEqual(requests.at(-1).values, ['18', multiline, 'true'], '执行传递嵌套条件和原始多行值');
    assert.equal(requests.at(-1).readOnly, true);
    const sqlPreview = settings.getByRole('textbox', { name: 'SQL预览', exact: true });
    await page.waitForFunction(() => document.querySelector('.cm-content[aria-label="SQL预览"]')?.textContent.includes('O\'\'Reilly'));
    const previewText = await sqlPreview.innerText();
    assert.ok(previewText.includes('E\'18\'::numeric') && previewText.includes('E\'true\'::boolean'), '预览直接显示代入后的类型值');
    assert.ok(previewText.includes('O\'\'Reilly') && previewText.includes('\\\\text'), '预览正确转义引号与反斜杠');
    assert.ok(!previewText.includes('$1'), '预览不再显示参数占位符');
    assert.equal(await settings.getByText(/^参数：/).count(), 0, '不再单独展示参数列表');
    assert.ok(requests.at(-1).sql.includes('$1'), '实际执行仍然参数化');
    const previewPadding = await sqlPreview.evaluate(element => {
        const content = getComputedStyle(element); const line = getComputedStyle(element.querySelector('.cm-line'));
        return [content.paddingTop, content.paddingBottom, line.paddingLeft, line.paddingRight].map(parseFloat);
    });
    const previewPaddingBase = await page.locator('html').evaluate(element => parseFloat(getComputedStyle(element).fontSize) * 0.375);
    assert.deepEqual(previewPadding, [previewPaddingBase + 1, previewPaddingBase + 1, previewPaddingBase + 3, previewPaddingBase + 3],
        '预览上下内边距一致，左右保持不变');
    await mkdir('../../.agentism/work/files', { recursive: true });
    const groupLines = await filters.evaluate(root => [root, ...root.querySelectorAll('[data-filter-depth]')].map(group => ({
        depth: Number(group.dataset.filterDepth), width: getComputedStyle(group).borderLeftWidth, color: getComputedStyle(group).borderLeftColor,
        borders: ['Top', 'Right', 'Bottom', 'Left'].map(side => getComputedStyle(group)['border' + side + 'Width']),
        background: getComputedStyle(group).backgroundColor, radius: getComputedStyle(group).borderRadius,
        top: group.getBoundingClientRect().top, bottom: group.getBoundingClientRect().bottom,
    })));
    const buttonRadius = await settings.getByRole('button', { name: '添加条件', exact: true }).evaluate(button => getComputedStyle(button).borderRadius);
    assert.ok(groupLines.every(group => group.borders.every(width => width === '0px') && parseFloat(group.radius) === parseFloat(buttonRadius) + 2),
        '各层无边框，圆角比普通按钮大2px');
    assert.ok(groupLines.every(group => {
        const [r, g, b] = group.background.match(/\d+/g).map(Number);
        return r === g && g === b;
    }), '分组仅使用中性灰色背景');
    assert.equal(await settings.getByText('分组', { exact: true }).count(), 0, '子组不显示分组文字');
    await settings.locator('[data-root-logic-icon]').waitFor();
    assert.notEqual(groupLines[0].background, groupLines[1].background, '内外层使用深浅不同的灰色背景');
    assert.equal(await settings.getByRole('heading', { name: '筛选条件', exact: true }).evaluate(title => title.closest('[data-filter-group]')), null,
        '筛选条件标题必须在最外层容器之外');
    assert.ok(groupLines[0].top <= groupLines[1].top && groupLines[0].bottom >= groupLines[1].bottom, '外层背景容器包含所有内层分组');
    for (const [fieldName, addName] of [['条件 1 字段', '添加条件'], ['条件 2.1 字段', '分组 2 添加条件']]) {
        const field = await settings.getByRole('combobox', { name: fieldName, exact: true }).evaluate(element => ({
            left: element.getBoundingClientRect().left, height: element.getBoundingClientRect().height, font: getComputedStyle(element).fontSize,
        }));
        const action = await settings.getByRole('button', { name: addName, exact: true }).evaluate(element => ({
            left: element.getBoundingClientRect().left, height: element.getBoundingClientRect().height, font: getComputedStyle(element).fontSize,
        }));
        assert.deepEqual(action, field, '添加操作与内容区左对齐，字号及控件高度一致');
    }
    const deleteAlignment = await settings.getByRole('button', { name: '删除分组 2', exact: true }).evaluate(element => ({
        right: element.getBoundingClientRect().right, rowRight: element.parentElement.getBoundingClientRect().right,
    }));
    assert.equal(deleteAlignment.right, deleteAlignment.rowRight, '分组删除按钮靠行最右侧');
    await page.screenshot({ path: '../../.agentism/work/files/query-builder-check.png' });
    // 同组原生拖动排序；只移动，不复制，ID和值保持。
    const rows = filters.locator('[data-filter-group]').last().locator(':scope > div > [data-filter-node]');
    const before = await rows.evaluateAll(nodes => nodes.map(node => node.dataset.filterNode));
    const childHandle = settings.getByRole('button', { name: '拖动条件 2.2', exact: true });
    const target = rows.first().locator(':scope > div').first();
    const layout = () => filters.evaluate(root => [root, ...root.querySelectorAll('[data-filter-node]')].map(element => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top, height: rect.height };
    }));
    const initialLayout = await layout();

    const indicatorTransfer = await page.evaluateHandle(() => new DataTransfer());
    const conditionSize = await rows.last().boundingBox();
    await childHandle.dispatchEvent('dragstart', { dataTransfer: indicatorTransfer });
    const conditionImage = await page.evaluate(() => window.__filterDragImage);
    assert.equal(conditionImage.width, conditionSize.width, '条件预览覆盖整张卡片宽度');
    assert.equal(conditionImage.height, conditionSize.height, '条件预览包含字段和值的全部行');
    assert.equal(conditionImage.fields, 1);
    assert.equal(conditionImage.opacity, '1', '跟手快照不继承原位淡化');
    assert.equal(await rows.last().locator(':scope > div').first().evaluate(element => getComputedStyle(element).opacity), '0.25',
        '原位条件卡片明显淡化');
    await target.evaluate((element, dataTransfer) => {
        const rect = element.getBoundingClientRect();
        element.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer,
            clientX: rect.left + 20, clientY: rect.top + 1 }));
    }, indicatorTransfer);
    assert.deepEqual(await layout(), initialLayout, '块间落点线不能改变任何块的位置或高度');
    assert.equal(await rows.first().evaluate(element => getComputedStyle(element, '::after').height), '1px', '落点显示1px覆盖线');
    const groupFooter = filters.locator(':scope > div').last();
    await groupFooter.dispatchEvent('dragover', { dataTransfer: indicatorTransfer });
    assert.deepEqual(await layout(), initialLayout, '组末落点线不能改变任何块的位置或高度');
    assert.equal(await groupFooter.evaluate(element => getComputedStyle(element, '::after').height), '1px');
    assert.equal(await groupFooter.evaluate(element => getComputedStyle(element, '::after').top), '0px', '组尾落点线位于操作行上方');
    await childHandle.dispatchEvent('dragend', { dataTransfer: indicatorTransfer });
    await indicatorTransfer.dispose();
    assert.equal(await page.locator('[data-filter-drag-preview]').count(), 0, '取消拖动后清理快照');
    for (const index of [0, 1]) {
        const stationaryHandle = settings.getByRole('button', { name: '拖动条件 2.' + (index + 1), exact: true });
        const stationaryTransfer = await page.evaluateHandle(() => new DataTransfer());
        await stationaryHandle.dispatchEvent('dragstart', { dataTransfer: stationaryTransfer });
        const stationaryHover = await rows.nth(index).locator(':scope > div').first().evaluate((element, dataTransfer) => {
            const rect = element.getBoundingClientRect();
            const event = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer,
                clientX: rect.left + 20, clientY: rect.bottom - 1 });
            element.dispatchEvent(event);
            return { accepted: event.defaultPrevented, effect: dataTransfer.dropEffect };
        }, stationaryTransfer);
        assert.deepEqual(stationaryHover, { accepted: false, effect: 'none' }, '原位下方及紧邻下一项前均不是有效落点');
        assert.equal(await filters.locator('[class*="after:bg-accent"]').count(), 0, '顺序不变时不显示高亮线');
        assert.deepEqual(await layout(), initialLayout);
        await stationaryHandle.dispatchEvent('dragend', { dataTransfer: stationaryTransfer });
        await stationaryTransfer.dispose();
    }
    await childHandle.dragTo(target, { targetPosition: { x: 20, y: 2 } });
    const after = await rows.evaluateAll(nodes => nodes.map(node => node.dataset.filterNode));
    assert.deepEqual(after, [...before].reverse(), '条件拖动重排');
    const firstHandle = settings.getByRole('button', { name: '拖动条件 2.1', exact: true });
    await firstHandle.focus(); await page.keyboard.press('Alt+ArrowDown');
    assert.deepEqual(await rows.evaluateAll(nodes => nodes.map(node => node.dataset.filterNode)), before, '键盘排序');
    // 组头不再作为落点；即使强制drop也不改变结构。
    const rootConditionHandle = settings.getByRole('button', { name: '拖动条件 1', exact: true });
    const nestedHeader = filters.locator('[data-filter-depth="1"] > div').first();
    const headerTransfer = await page.evaluateHandle(() => new DataTransfer());
    await rootConditionHandle.dispatchEvent('dragstart', { dataTransfer: headerTransfer });
    const headerHover = await nestedHeader.evaluate((element, dataTransfer) => {
        const event = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer });
        element.dispatchEvent(event);
        return { accepted: event.defaultPrevented, effect: dataTransfer.dropEffect };
    }, headerTransfer);
    assert.deepEqual(headerHover, { accepted: false, effect: 'none' }, '组头完全不接受放置');
    assert.equal(await filters.locator('.bg-blue-50, [class*="after:bg-accent"]').count(), 0, '组头不高亮也不显示落点线');
    await nestedHeader.dispatchEvent('drop', { dataTransfer: headerTransfer });
    await rootConditionHandle.dispatchEvent('dragend', { dataTransfer: headerTransfer });
    await headerTransfer.dispose();
    assert.equal(await filters.locator(':scope > div > [data-filter-node]').count(), 2, '组头drop不移入分组');
    // 通过操作行上方的明确落点，将根条件追加到嵌套组。
    await settings.getByRole('button', { name: '拖动条件 1', exact: true }).dragTo(
        settings.getByRole('button', { name: '分组 2 添加条件', exact: true }).locator('..'), { targetPosition: { x: 30, y: 2 } },
    );
    assert.equal(await filters.locator(':scope > div > [data-filter-node]').count(), 1, '跨组移动后根组只剩分组');
    assert.equal(await settings.getByRole('combobox', { name: /条件 1\.[123] 字段/ }).count(), 3, '跨组移动不丢失条件');
    // 分组整体也可排序，且不修改内部逻辑。
    await settings.getByRole('button', { name: '添加条件', exact: true }).click();
    const rootOrder = await filters.locator(':scope > div > [data-filter-node]').evaluateAll(nodes => nodes.map(node => node.dataset.filterNode));
    await settings.getByRole('button', { name: '拖动分组 1', exact: true }).focus();
    await page.keyboard.press('Alt+ArrowDown');
    assert.deepEqual(await filters.locator(':scope > div > [data-filter-node]').evaluateAll(nodes => nodes.map(node => node.dataset.filterNode)), [...rootOrder].reverse());
    // 刷新后恢复当前Tab的条件树。
    await page.waitForTimeout(300);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('tuskbase.tabs.v1')).tabs[0].builder.where);
    await page.reload();
    await settings.getByRole('combobox', { name: '分组 2 关系', exact: true }).waitFor();
    const restored = await page.evaluate(() => JSON.parse(localStorage.getItem('tuskbase.tabs.v1')).tabs[0].builder.where);
    assert.deepEqual(restored, stored, 'Tab恢复完整条件树');
    // IN多行、范围双值、JSON校验和NULL隐藏值。
    await removeFilters();
    await settings.getByRole('button', { name: '添加条件', exact: true }).click();
    await select('条件 1 字段', 'age');
    await select('条件 1 运算符', '属于 IN');
    await settings.getByRole('button', { name: '条件 1 值多行编辑', exact: true }).click();
    await editor.getByRole('textbox', { name: '多行值' }).fill('18\n21\n30');
    await editor.getByRole('button', { name: '应用', exact: true }).click();
    await run.click(); await page.waitForTimeout(100);
    assert.deepEqual(requests.at(-1).values, ['18', '21', '30']);
    await select('条件 1 运算符', '区间 [a, b]');
    await settings.getByRole('button', { name: '条件 1 值多行编辑', exact: true }).click();
    await editor.getByRole('textbox', { name: '多行值' }).fill('18');
    await editor.getByRole('button', { name: '应用', exact: true }).click();
    await settings.getByRole('textbox', { name: '条件 1 上限', exact: true }).fill('30');
    await run.click(); await page.waitForTimeout(100);
    assert.deepEqual(requests.at(-1).values, ['18', '30']);
    await select('条件 1 字段', 'payload');
    await select('条件 1 运算符', '等于');
    await settings.getByRole('textbox', { name: '条件 1 值', exact: true }).fill('{bad}');
    assert.ok(await run.isEnabled());
    assert.equal(await settings.getByText('请输入有效 JSON', { exact: true }).count(), 0);
    await run.click(); await page.waitForTimeout(100);
    assert.ok(!requests.at(-1).sql.includes('WHERE'));
    await checkValueTone(settings.getByRole('textbox', { name: '条件 1 值', exact: true }), true);
    await settings.getByRole('button', { name: '条件 1 值多行编辑', exact: true }).click();
    await editor.getByRole('textbox', { name: '多行值' }).fill('{still invalid}');
    assert.ok(await editor.getByRole('button', { name: '应用', exact: true }).isEnabled(), '编辑器允许保留未完成输入');
    await editor.getByRole('button', { name: '应用', exact: true }).click();
    await page.screenshot({ path: '../../.agentism/work/files/query-builder-incomplete.png' });
    await select('条件 1 运算符', '为 NULL');
    assert.equal(await settings.getByRole('combobox', { name: '条件 1 值类型', exact: true }).count(), 0);
    assert.ok(await run.isEnabled());

    // 分组整体原生拖动、嵌套上限和窄面板布局。
    await removeFilters();
    await settings.getByRole('button', { name: '添加分组', exact: true }).click();
    await settings.getByRole('button', { name: '分组 1 添加条件', exact: true }).click();
    await settings.getByRole('textbox', { name: '条件 1.1 值', exact: true }).fill('A');
    await settings.getByRole('button', { name: '添加分组', exact: true }).click();
    const groupsBefore = await filters.locator(':scope > div > [data-filter-node]').evaluateAll(nodes => nodes.map(node => node.dataset.filterNode));
    await settings.getByRole('button', { name: '拖动分组 2', exact: true }).dragTo(
        filters.locator('[data-filter-group]').first(), { targetPosition: { x: 12, y: 2 } },
    );
    assert.deepEqual(await filters.locator(':scope > div > [data-filter-node]').evaluateAll(nodes => nodes.map(node => node.dataset.filterNode)), [...groupsBefore].reverse());
    await settings.getByRole('button', { name: '删除分组 2', exact: true }).click();
    for (const path of ['1']) {
        await settings.getByRole('button', { name: '分组 ' + path + ' 添加分组', exact: true }).click();
    }
    assert.ok(await settings.getByRole('button', { name: '分组 1.1 添加分组', exact: true }).isDisabled());
    await settings.getByRole('button', { name: '分组 1.1 添加条件', exact: true }).click();
    await settings.getByRole('textbox', { name: '条件 1.1.1 值', exact: true }).fill('Deep condition');
    await page.setViewportSize({ width: 1200, height: 1000 });
    const overflow = await filters.evaluate(root => root.scrollWidth > root.clientWidth + 1);
    assert.equal(overflow, false, '最深分组不造成侧栏横向溢出');
    await page.getByRole('status', { name: '条件 1.1.1 值处理中', exact: true }).waitFor({ state: 'hidden' });
    // 父组拖到子组上，拖动阶段就必须拒绝，而不只是放下后才拒绝。
    const parentHandle = settings.getByRole('button', { name: '拖动分组 1', exact: true });
    const childFooter = filters.locator('[data-filter-depth="2"] > div').last();
    const hierarchy = () => filters.evaluate(root => [...root.querySelectorAll('[data-filter-node]')].map(node => ({
        id: node.dataset.filterNode, parent: node.parentElement.closest('[data-filter-group]').dataset.filterGroup,
    })));
    const originalHierarchy = await hierarchy();
    const transfer = await page.evaluateHandle(() => new DataTransfer());
    const parentSize = await filters.locator('[data-filter-depth="1"]').boundingBox();
    await parentHandle.dispatchEvent('dragstart', { dataTransfer: transfer });
    const groupImage = await page.evaluate(() => window.__filterDragImage);
    assert.equal(groupImage.width, parentSize.width, '分组预览覆盖整个分组宽度');
    assert.equal(groupImage.height, parentSize.height, '分组预览包含所有子组和条件');
    assert.equal(groupImage.groups, 2);
    assert.equal(groupImage.fields, 1);
    assert.equal(groupImage.opacity, '1');
    assert.equal(await filters.locator('[data-filter-depth="1"]').evaluate(element => getComputedStyle(element).opacity), '0.25');
    const hover = await childFooter.evaluate((element, dataTransfer) => {
        const box = element.getBoundingClientRect();
        const event = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer,
            clientX: box.left + 20, clientY: box.top + box.height / 2 });
        element.dispatchEvent(event);
        return { accepted: event.defaultPrevented, effect: dataTransfer.dropEffect };
    }, transfer);
    assert.deepEqual(hover, { accepted: false, effect: 'none' }, '子组不能显示为父组的有效落点');
    await childFooter.dispatchEvent('drop', { dataTransfer: transfer });
    await parentHandle.dispatchEvent('dragend', { dataTransfer: transfer });
    assert.deepEqual(await hierarchy(), originalHierarchy, '强制触发drop也不能把父组移入子组');
    await transfer.dispose();
    assert.equal(await page.locator('[data-filter-drag-preview]').count(), 0, '放下后清理分组快照');
    await page.screenshot({ path: '../../.agentism/work/files/query-builder-narrow.png' });
    await settings.getByRole('button', { name: '条件 1.1.1 值多行编辑', exact: true }).click();
    await editor.getByRole('textbox', { name: '多行值' }).fill('line one\nline two');
    await page.screenshot({ path: '../../.agentism/work/files/query-builder-multiline.png' });
    await page.keyboard.press('Escape');
    await settings.getByRole('button', { name: '删除分组 1', exact: true }).click();
    assert.equal(await filters.locator('[data-filter-node]').count(), 0, '删除分组同时删除子树');

    // Proxy执行仍使用原SQL协议，所有值为text参数，类型由SQL显式转换。
    let proxyRequest;
    await page.route('http://127.0.0.1:31998/**', async route => {
        proxyRequest = route.request().postDataJSON();
        await route.fulfill({ json: { ok: true, data: { columns: [{ name: 'name' }], rows: [['Alice']], elapsedMs: 1, truncated: false } } });
    });
    await page.evaluate(async ({ apiPath, query }) => {
        const configs = JSON.parse(localStorage.getItem('tuskbase.connections.v1'));
        localStorage.setItem('tuskbase.connections.v1', JSON.stringify([...configs, {
            id: 'proxy', name: 'Proxy', type: 'proxy', url: 'http://127.0.0.1:31998', token: 'test-only', instanceId: 'pg', database: 'postgres',
        }]));
        const { api } = await import(apiPath);
        await api(`/api/${encodeURIComponent(JSON.stringify(['proxy', 'postgres']))}/query`, {
            body: JSON.stringify({ mode: 'builder', query, readOnly: true }),
        });
    }, { apiPath, query: compilerChecks.nested.query });
    assert.equal(proxyRequest.readOnly, true);
    assert.deepEqual(proxyRequest.params.map(item => item.value), ['18', 'true', 'O\'Reilly\nvalue']);

    if (process.env.TUSKBASE_BUILDER_DB_TEST === '1') {
        container = execFileSync('docker', ['run', '--pull=never', '--rm', '-d', '--name', `tuskbase-builder-${randomUUID().slice(0, 8)}`,
            '-e', 'POSTGRES_PASSWORD=test-only', '-p', '127.0.0.1::5432', 'postgres:15-alpine'], { encoding: 'utf8' }).trim();
        const port = execFileSync('docker', ['port', container, '5432/tcp'], { encoding: 'utf8' }).trim().split(':').at(-1);
        const config = { ...direct, host: '127.0.0.1', port: Number(port) };
        let ready = false;
        for (let i = 0; i < 60; i++) {
            try { await runDirect(config, 'test'); ready = true; break; } catch { await new Promise(resolve => setTimeout(resolve, 250)); }
        }
        assert.ok(ready, '隔离数据库启动成功');
        execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', `
            CREATE TABLE people (name text, age integer, enabled boolean, payload jsonb);
            INSERT INTO people VALUES ('Alice',18,true,'{"key":1}'),('Bob',21,false,NULL),('Cara%_',30,true,'{}');
            CREATE TABLE typed_values (word text, huge numeric, day date, happened timestamp, zoned timestamptz, guid uuid, legacy_json json);
            INSERT INTO typed_values VALUES ('typed',9007199254740993.123456789,'2026-01-01','2026-01-01 12:00:00',
                '2026-01-01 12:00:00+08:00','12345678-1234-1234-1234-123456789abc','{"key":1}');
        `]);
        const expected = { invalidMixed: ['Alice'], invalidGroup: ['Bob'], allInvalid: ['Alice', 'Bob', 'Cara%_'],
            nested: ['Alice', 'Cara%_'], injection: [], in: ['Alice', 'Bob'], notIn: ['Cara%_'], between: ['Alice', 'Bob'],
            betweenOpen: [], betweenLeftOpen: ['Bob'], betweenRightOpen: ['Alice'], contains: ['Cara%_'], notContains: ['Alice', 'Bob'],
            startsWith: ['Alice'], endsWith: ['Alice'], json: ['Alice'], isNull: ['Bob'], notNull: ['Alice', 'Cara%_'],
            numeric: ['typed'], date: ['typed'], timestamp: ['typed'], timestamptz: ['typed'], uuid: ['typed'], legacyJson: ['typed'] };
        for (const [name, test] of Object.entries(compilerChecks)) {
            const parameterized = await runDirect(config, 'query', { sql: test.parameterized.text, values: test.parameterized.values, readOnly: true });
            const inline = await runDirect(config, 'query', { sql: test.inline.text, values: [], readOnly: true });
            assert.deepEqual(parameterized.rows.map(row => row[0]), expected[name], name);
            assert.deepEqual(inline.rows, parameterized.rows, `${name} Raw SQL与参数执行一致`);
            const count = await runDirect(config, 'query', { sql: test.count.text, values: test.count.values, readOnly: true });
            assert.equal(Number(count.rows[0][0]), expected[name].length, `${name} 计数条件一致`);
        }
        live = true;
        const throughClient = await page.evaluate(async ({ direct, apiPath, query }) => {
            localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id: 'live', name: 'Live', type: 'direct', direct }]));
            const { api } = await import(apiPath);
            return api(`/api/${encodeURIComponent(JSON.stringify(['live', 'postgres']))}/query`, {
                body: JSON.stringify({ mode: 'builder', query, readOnly: true }),
            });
        }, { direct: config, apiPath, query: compilerChecks.nested.query });
        assert.equal(throughClient.rows.length, 2, 'Client直连执行新条件树');
        console.log('PostgreSQL 15: nested logic, typed values, operators, count and Raw SQL checks passed');
    }
    assert.deepEqual(errors, [], '浏览器无未捕获错误');
    console.log('Query Builder compiler, nested groups, type inputs, multiline editor, drag, persistence and proxy checks passed');
} finally {
    if (container) execFileSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
    await browser?.close();
    await server.close();
}
