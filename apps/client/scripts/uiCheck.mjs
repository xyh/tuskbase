import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

// 使用前端预览服务验证生产产物，随机监听并在结束时关闭
const { httpServer: server } = await preview({ preview: { host: '127.0.0.1', port: 0, strictPort: true } });
let browser;
try {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    const apiRequests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
        if (new URL(request.url()).pathname.startsWith('/api/')) apiRequests.push(request.url());
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    let rootSize;
    const sizes = { xs: { height: 1.75, font: 0.8461538 }, sm: { height: 2, font: 0.9230769 }, md: { height: 2.25, font: 1 } };
    const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.1, message);
    async function checkSize(control, size) {
        const metrics = await control.evaluate((element) => ({
            height: element.getBoundingClientRect().height,
            font: parseFloat(getComputedStyle(element).fontSize),
        }));
        near(metrics.height, sizes[size].height * rootSize, `${size}控件高度`);
        near(metrics.font, sizes[size].font * rootSize, `${size}控件字号`);
    }
    async function checkFocus() {
        const style = await page.evaluate(() => {
            const style = getComputedStyle(document.activeElement);
            return { outline: style.outlineStyle, shadow: style.boxShadow };
        });
        assert.equal(style.outline, 'none', '键盘聚焦不得出现外层轮廓');
        assert.equal(style.shadow, 'none', '键盘聚焦不得出现外层光环');
    }
    const popup = page.getByRole('listbox');
    const popupFrame = page.locator('[data-select-popup][data-open]');
    async function settlePopup() {
        await popup.waitFor();
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await popupFrame.evaluate((element) => Promise.all(element.getAnimations().map((animation) => animation.finished)));
    }
    async function waitClosed() {
        await popup.waitFor({ state: 'hidden' });
        await page.waitForFunction(() => !document.querySelector('[data-base-ui-inert]'));
    }

    // 保留项目字号基准，组件和demo采用Agentism的API与展示结构
    await page.goto(base + '/#/ui');
    await page.waitForURL('**/#/ui/button');
    await page.getByText('UI / BUTTON', { exact: true }).waitFor();
    rootSize = await page.locator('html').evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
    near(await page.locator('body').evaluate((element) => parseFloat(getComputedStyle(element).fontSize)), rootSize, '默认正文等于根字号');
    const typeScale = await page.evaluate(() => ['2xs', 'xs', 'sm', 'base', 'lg', 'xl'].map((size) => {
        const element = document.createElement('span');
        element.className = 'text-' + size;
        document.body.append(element);
        const font = parseFloat(getComputedStyle(element).fontSize);
        element.remove();
        return font;
    }));
    assert.equal(typeScale.length, 6);
    assert.ok(typeScale.every((font, index) => index === 0 || font > typeScale[index - 1]), '六档字号依次递增');
    near(typeScale[3], rootSize, 'text-base等于根字号');
    assert.equal(await page.locator('main > header').count(), 0);
    assert.equal(await page.getByRole('link', { name: 'Button', exact: true }).getAttribute('aria-current'), 'page');
    const matrix = page.getByRole('heading', { name: 'APPEARANCE MATRIX' }).locator('..');
    assert.equal(await matrix.getByRole('button').count(), 9);
    const backgrounds = [];
    for (const button of await matrix.getByRole('button').all()) {
        const style = await button.evaluate((element) => {
            const style = getComputedStyle(element);
            return { weight: style.fontWeight, background: style.backgroundColor };
        });
        assert.equal(style.weight, '400');
        backgrounds.push(style.background);
    }
    assert.equal(backgrounds[0], 'rgb(238, 238, 238)', 'neutral soft采用参考项目底色');
    assert.equal(backgrounds[3], 'rgb(230, 239, 255)', 'accent soft采用参考项目底色');
    assert.equal(backgrounds[6], 'rgb(255, 239, 239)', 'danger soft采用参考项目底色');
    for (const [size, name] of [['md', 'Medium'], ['sm', 'Small'], ['xs', 'Extra Small']]) {
        await checkSize(page.getByRole('button', { name, exact: true }), size);
    }
    assert.equal(await page.getByRole('button', { name: 'Disabled', exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole('button', { pressed: true }).count(), 1);
    assert.equal(await page.locator('button[aria-busy="true"]').count(), 6);
    for (const button of await page.locator('button[aria-busy="true"]').all()) assert.equal(await button.isDisabled(), true);
    await page.mouse.move(0, 0);
    await page.getByRole('button', { name: 'Medium', exact: true }).focus();
    for (let index = 0; index < 8; index++) {
        await page.keyboard.press('Tab');
        await checkFocus();
    }

    // Input照参考项目展示尺寸、按钮组合和可清除状态
    await page.getByRole('link', { name: 'Input', exact: true }).click();
    for (const [index, size, placeholder] of [[0, 'md', 'Medium input'], [1, 'sm', 'Small input'], [2, 'xs', 'Extra small input']]) {
        const input = page.getByPlaceholder(placeholder, { exact: true }).first();
        await checkSize(input, size);
        assert.equal(await input.getAttribute('size'), null);
        const combinedInput = page.getByPlaceholder(placeholder, { exact: true }).nth(1);
        const button = page.getByRole('button', { name: '提交', exact: true }).nth(index);
        await checkSize(combinedInput, size);
        await checkSize(button, size);
        near((await combinedInput.boundingBox()).y, (await button.boundingBox()).y, '同尺寸组合顶边对齐');
        await input.focus();
        await checkFocus();
    }
    const clearable = page.getByPlaceholder('Clearable input');
    await clearable.fill('ui-check');
    await page.getByRole('button', { name: '清除输入内容' }).click();
    assert.equal(await clearable.inputValue(), '');
    assert.equal(await clearable.evaluate((element) => document.activeElement === element), true);

    // Select的尺寸、外观、图标、自定义值与状态直接沿用参考demo
    await page.goto(base + '/#/ui/select');
    await page.reload();
    const medium = page.getByLabel('中尺寸选择器', { exact: true });
    const small = page.getByLabel('小尺寸选择器', { exact: true });
    await medium.waitFor();
    assert.ok((await medium.innerText()).includes('选择一个选项'));
    assert.ok((await small.innerText()).includes('选项二'));
    for (const [control, size] of [[medium, 'md'], [small, 'sm']]) {
        await checkSize(control, size);
        await control.focus();
        await checkFocus();
        const box = await control.boundingBox();
        const arrow = await control.locator('svg').boundingBox();
        near(arrow.width, rootSize * (size === 'sm' ? 0.9230769 : 1), '箭头随尺寸缩放');
        near(arrow.y + arrow.height / 2, box.y + box.height / 2, '箭头垂直居中');
        near(box.x + box.width - arrow.x - arrow.width, 1 + rootSize * (size === 'sm' ? 0.5 : 0.625), '箭头留白随尺寸变化');
    }
    await small.click();
    await settlePopup();
    await checkSize(page.getByRole('option', { name: '选项一', exact: true }), 'sm');
    assert.equal(await page.getByRole('option', { name: '不可用选项' }).getAttribute('aria-disabled'), 'true');
    await page.getByRole('option', { name: '选项一', exact: true }).click();
    await waitClosed();
    assert.ok((await small.innerText()).includes('选项一'));
    assert.ok((await page.getByLabel('标准外观选择器', { exact: true }).innerText()).includes('文档'));
    assert.ok((await page.getByLabel('自定义选择器', { exact: true }).innerText()).includes('自定义'));
    await medium.click();
    await settlePopup();
    await checkSize(page.getByRole('option', { name: '选项一', exact: true }), 'md');
    const triggerBox = await medium.boundingBox();
    const popupBox = await popupFrame.boundingBox();
    assert.ok(popupBox.y >= triggerBox.y + triggerBox.height + 4, '弹层不能覆盖按钮');
    assert.ok(popupBox.width >= triggerBox.width - 2, '弹层不能窄于按钮');
    await page.getByRole('option', { name: '选项二', exact: true }).click();
    await waitClosed();
    await medium.click();
    await settlePopup();
    await page.keyboard.press('Escape');
    await waitClosed();
    await medium.focus();
    await page.keyboard.press('Space');
    await settlePopup();
    await page.mouse.move(0, 0);
    await page.getByRole('option', { name: '不可用选项' }).focus();
    await page.keyboard.press('Enter');
    assert.ok((await medium.innerText()).includes('选项二'));
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.activeElement?.textContent === '选项四');
    await page.keyboard.press('Enter');
    await waitClosed();
    assert.ok((await medium.innerText()).includes('选项四'));
    assert.equal(await page.getByLabel('禁用选择器', { exact: true }).isDisabled(), true);
    await medium.click();
    await settlePopup();
    const outside = await page.getByText('UI / SELECT', { exact: true }).boundingBox();
    await page.mouse.click(outside.x + outside.width / 2, outside.y + outside.height / 2);
    await waitClosed();

    // 独立验证短视口碰撞翻转
    await page.setViewportSize({ width: 1440, height: 360 });
    await page.reload();
    const combined = page.getByLabel('组合选择器', { exact: true });
    await combined.scrollIntoViewIfNeeded();
    await combined.click();
    await settlePopup();
    const smallTrigger = await combined.boundingBox();
    const smallPopup = await popupFrame.boundingBox();
    assert.ok(smallPopup.y >= 0 && smallPopup.y + smallPopup.height <= 361, '弹层不得溢出视口');
    assert.ok(smallPopup.y + smallPopup.height <= smallTrigger.y || smallPopup.y >= smallTrigger.y + smallTrigger.height, '翻转后仍不能覆盖按钮');
    await page.keyboard.press('Escape');
    await waitClosed();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('link', { name: 'Field', exact: true }).click();
    await page.getByLabel('查询名称').fill('组件查询');
    await page.getByRole('status').filter({ hasText: '组件查询' }).waitFor();
    assert.deepEqual(apiRequests, []);

    // 验证调用迁移后的工作台，不请求真实数据库
    await page.addInitScript(() => localStorage.setItem('tuskbase.connections.v1', JSON.stringify([{ id: 'mock', name: '模拟连接', type: 'proxy', url: 'http://127.0.0.1:31012', token: 'test', instanceId: 'mock', database: 'postgres' }])));
    const queryReadOnly = [];
    const querySql = [];
    await page.route('**/v2/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith('/queries/execute')) {
            queryReadOnly.push(route.request().postDataJSON().readOnly);
            querySql.push(route.request().postDataJSON().sql);
        }
        let body;
        if (path === '/v2/info') body = { protocolVersion: '2.0' };
        else if (path === '/v2/instances/list') body = { instances: [{ id: 'mock', name: '模拟实例' }] };
        else if (path.endsWith('/databases/list')) body = { databases: [{ name: 'postgres' }] };
        else if (path.endsWith('/schemas/list')) body = { schemas: [{ name: 'public' }] };
        else if (path.endsWith('/tables/list')) body = { tables: [{ schema: 'public', name: 'demo_rows', kind: 'table' }, ...Array.from({ length: 100 }, (_, i) => ({ schema: 'public', name: `table_${i}`, kind: 'table' }))] };
        else if (path.endsWith('/columns/list')) body = { columns: [{ name: 'id', type: 'integer', nullable: false, primaryKey: true }] };
        else if (path.endsWith('/queries/execute') && route.request().postDataJSON().sql.startsWith('SELECT COUNT(*)')) body = { columns: [{ name: 'count' }], rows: [['12345']], elapsedMs: 1, truncated: false };
        else body = { columns: [{ name: 'id', typeOid: 23 }, { name: 'payload', typeOid: 3802 }, { name: 'plain', typeOid: 25 }, { name: 'invalid', typeOid: 114 }], rows: [['1', '{"nested":1}', '{"plain":2}', '{bad']], elapsedMs: 1, truncated: false };
        await route.fulfill({ json: body });
    });
    await page.goto(base + '/');
    await page.getByRole('button', { name: '设置', exact: true }).click();
    const connectionName = page.getByRole('dialog').locator('[aria-label="连接名称"]');
    await connectionName.getByText('模拟实例', { exact: true }).waitFor();
    assert.equal(await connectionName.getByText('模拟连接', { exact: true }).count(), 1, '连接管理独立展示Proxy名称');
    assert.equal(await connectionName.locator('span[aria-hidden="true"]').count(), 1, 'Proxy名称与真实实例名通过CSS分隔和间距排列');
    await page.getByRole('button', { name: '连接 模拟连接', exact: true }).click();
    await page.getByLabel('选择数据库').click();
    await page.getByRole('option', { name: 'postgres', exact: true }).click();
    await page.getByRole('button', { name: '连接', exact: true }).click();
    await page.getByRole('button', { name: /^模拟连接/ }).waitFor();
    const tree = page.getByRole('navigation', { name: '数据表' });
    const viewport = tree.locator('..').locator('..');
    const schema = page.getByRole('button', { name: 'public', exact: true });
    await page.getByRole('button', { name: 'table_0', exact: true }).waitFor();
    await page.getByRole('button', { name: 'demo_rows', exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '收藏', exact: true }).click();
    const favoriteFilter = page.getByRole('button', { name: '只看收藏' });
    const favoriteStar = favoriteFilter.locator('svg');
    const savedStar = page.getByRole('button', { name: 'demo_rows', exact: true }).getByLabel('已收藏');
    assert.notEqual(await favoriteStar.evaluate(element => getComputedStyle(element).color), await savedStar.evaluate(element => getComputedStyle(element).color), '筛选关闭时不使用收藏黄色');
    assert.equal(await favoriteStar.evaluate(element => getComputedStyle(element).color), await favoriteFilter.evaluate(element => getComputedStyle(element).color), '筛选关闭时星标沿用按钮灰色');
    assert.equal(await favoriteStar.evaluate(element => getComputedStyle(element).fill), 'none', '筛选关闭时使用空心星标');
    await favoriteFilter.click();
    assert.equal(await favoriteFilter.getAttribute('aria-pressed'), 'true', '收藏筛选开启时保留激活状态');
    assert.equal(await favoriteStar.evaluate(element => getComputedStyle(element).color), await savedStar.evaluate(element => getComputedStyle(element).color), '筛选开启后星标与表收藏使用同一黄色');
    assert.equal(await favoriteStar.evaluate(element => getComputedStyle(element).fill), await savedStar.evaluate(element => getComputedStyle(element).fill), '筛选开启时使用与收藏一致的黄色填充');
    await page.getByRole('button', { name: 'demo_rows', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'table_0', exact: true }).count(), 0, '收藏筛选隐藏未收藏的表');
    await page.reload();
    await page.getByRole('button', { name: '只看收藏' }).click();
    await page.getByRole('button', { name: 'demo_rows', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'table_0', exact: true }).count(), 0, '收藏在刷新后保留');
    await page.getByRole('button', { name: 'demo_rows', exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: '取消收藏' }).click();
    await page.getByText('没有匹配的数据表').waitFor();
    await page.getByRole('button', { name: '只看收藏' }).click();
    const tableSearch = page.getByLabel('筛选数据表');
    await tableSearch.fill('^table_0$');
    await page.getByRole('button', { name: 'table_0', exact: true }).waitFor();
    await page.waitForTimeout(300);
    assert.equal(await page.getByRole('button', { name: 'demo_rows', exact: true }).count(), 0, '支持正则筛选');
    await tableSearch.fill('[');
    await page.getByText('正则表达式无效').waitFor();
    await tableSearch.fill('');
    await page.getByRole('button', { name: 'demo_rows', exact: true }).waitFor();
    assert.equal(await schema.getAttribute('aria-expanded'), 'true');
    await schema.click();
    assert.equal(await schema.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.getByRole('button', { name: 'table_0', exact: true }).count(), 0);
    await schema.focus();
    await page.keyboard.press('Enter');
    assert.equal(await schema.getAttribute('aria-expanded'), 'true');
    await page.getByRole('button', { name: 'table_0', exact: true }).waitFor();
    await tree.hover();
    await page.mouse.wheel(0, 500);
    await page.waitForFunction((element) => element.scrollTop > 0, await viewport.elementHandle());
    assert.equal((await page.getByText('TUSKBASE', { exact: true }).boundingBox()).y >= 0, true, '滚动树时品牌保持可见');
    await tree.hover();
    const scrollbar = page.locator('.scroll-area-scrollbar').first();
    await scrollbar.waitFor({ state: 'visible' });
    const thumb = scrollbar.locator('.scroll-area-thumb');
    const beforeDrag = await viewport.evaluate((element) => element.scrollTop);
    const thumbBox = await thumb.boundingBox();
    await page.mouse.move(thumbBox.x + thumbBox.width / 2, thumbBox.y + thumbBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(thumbBox.x + thumbBox.width / 2, thumbBox.y + thumbBox.height / 2 + 100, { steps: 5 });
    await page.mouse.up();
    assert.ok(await viewport.evaluate((element) => element.scrollTop) > beforeDrag, '滚动条可拖拽');
    await page.getByRole('button', { name: 'demo_rows', exact: true }).scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: 'demo_rows', exact: true }).click();
    await page.getByRole('button', { name: '运行 ⌘ R', exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"] tbody tr'));
    assert.equal(queryReadOnly.at(-1), true, '默认查询必须只读');
    const resultHeader = page.locator('#result-panel > div').filter({ has: page.locator('thead') }).first();
    const hiddenHeader = page.locator('[aria-label="查询结果内容"] thead');
    assert.ok((await hiddenHeader.boundingBox()).height < 1, '隐藏表头不能占用纵向空间');
    assert.ok((await resultHeader.innerText()).includes('jsonb'), '表头显示字段类型');
    assert.ok(!(await resultHeader.innerText()).includes('int4'), 'id 列不显示类型');
    await page.locator('[aria-label="查询结果内容"] tbody tr').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: '查看整行 JSON' }).click();
    const jsonDialog = page.getByRole('dialog', { name: '查看整行 JSON' });
    await jsonDialog.waitFor();
    assert.ok(await page.locator('[data-slot="dialog-backdrop"], [data-testid="row-json-backdrop"]').count(), 'JSON 弹窗必须显示蒙层');
    assert.ok(await jsonDialog.locator('.cm-foldGutter').count(), 'JSON 支持折叠');
    const jsonContent = jsonDialog.locator('.cm-content');
    assert.ok((await jsonContent.innerText()).includes('\\"nested\\"'), '默认保留 JSON 字符串');
    await jsonDialog.getByLabel('解析 JSON 字段').click();
    const parsedContent = await jsonContent.innerText();
    assert.ok(parsedContent.includes('"nested": 1'), 'JSON 类型字段应被解析');
    assert.ok(parsedContent.includes('\\"plain\\"'), '普通文本不得被解析');
    assert.ok(parsedContent.includes('{bad'), '无效 JSON 保留原值');
    await jsonDialog.getByLabel('解析 JSON 字段').click();
    const foldMarker = jsonDialog.locator('.cm-foldGutter .cm-gutterElement:visible').filter({ has: page.locator('svg') }).first();
    const iconBox = await foldMarker.locator('svg').boundingBox();
    const lineBox = await jsonDialog.locator('.cm-content .cm-line').first().boundingBox();
    assert.ok(Math.abs(iconBox.y + iconBox.height / 2 - lineBox.y - lineBox.height / 2) < 2, '折叠图标应与代码行垂直居中');
    await foldMarker.click();
    assert.ok(await jsonDialog.locator('.cm-foldPlaceholder').count(), 'JSON 可以折叠');
    const wrapButton = jsonDialog.getByLabel('自动换行');
    const inactiveBackground = await wrapButton.evaluate(element => getComputedStyle(element).backgroundColor);
    await wrapButton.click();
    await page.mouse.move(0, 0);
    await wrapButton.evaluate(element => element.blur());
    await page.waitForTimeout(200);
    assert.equal(await wrapButton.getAttribute('aria-pressed'), 'true');
    assert.notEqual(await wrapButton.evaluate(element => getComputedStyle(element).backgroundColor), inactiveBackground, '折行开启时背景应有区别');
    assert.equal(await page.evaluate(() => localStorage.getItem('tuskbase.json-viewer.word-wrap')), 'true');
    await jsonDialog.getByLabel('关闭 JSON').click();
    const beforeReload = querySql.length;
    await page.reload();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"] tbody tr'));
    assert.equal(querySql.length, beforeReload + 1, '恢复当前标签后自动加载一次');
    await page.getByRole('tab', { name: 'demo_rows' }).click();
    assert.equal(querySql.length, beforeReload + 1, '恢复后的当前标签已加载，点击不重复查询');
    await page.locator('[aria-label="查询结果内容"] tbody tr').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: '查看整行 JSON' }).click();
    await jsonDialog.waitFor();
    assert.equal(await jsonDialog.getByLabel('自动换行').getAttribute('aria-pressed'), 'true', '重新加载后恢复折行设置');
    await jsonDialog.getByLabel('关闭 JSON').click();
    await page.getByRole('button', { name: 'count' }).click();
    await page.getByText('12,345 rows').waitFor();
    await page.getByRole('switch', { name: '写保护' }).click();
    await page.getByRole('button', { name: '运行 ⌘ R', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"] tbody tr'));
    assert.equal(queryReadOnly.at(-1), false, '解锁后允许写入');
    await page.getByRole('switch', { name: '写保护' }).click();
    const sort = page.getByLabel('排序字段', { exact: true });
    await sort.getByText('不指定排序', { exact: true }).waitFor();
    const beforeSameTab = querySql.length;
    await page.getByRole('tab', { name: 'demo_rows' }).click();
    assert.equal(querySql.length, beforeSameTab, '点击当前标签不重新查询');
    await page.getByRole('button', { name: 'table_0', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"] tbody tr'));
    const demoTab = page.getByRole('tab', { name: 'demo_rows', exact: true });
    const demoTable = page.getByRole('button', { name: 'demo_rows', exact: true });
    await demoTab.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '收藏', exact: true }).click();
    assert.equal(await demoTable.getByLabel('已收藏').count(), 1, 'Tab收藏同步左侧表列表');
    assert.equal(await page.getByRole('tab', { name: 'table_0', exact: true }).getAttribute('aria-selected'), 'true', '右键收藏非当前Tab不切换当前表');
    const savedFavorites = await page.evaluate(() => JSON.parse(localStorage.getItem('tuskbase.favorite-tables.v1')));
    assert.equal(savedFavorites.length, 1, 'Tab收藏使用已有的本地收藏存储');
    assert.deepEqual(JSON.parse(savedFavorites[0]).slice(1), ['public', 'demo_rows'], '收藏的是右键Tab对应的表');
    await demoTab.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '取消收藏', exact: true }).click();
    assert.equal(await demoTable.getByLabel('已收藏').count(), 0, 'Tab取消收藏同步左侧表列表');
    await demoTable.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '收藏', exact: true }).click();
    await demoTab.click({ button: 'right' });
    await page.getByRole('menuitem', { name: '取消收藏', exact: true }).click();
    assert.equal(await demoTable.getByLabel('已收藏').count(), 0, '左侧收藏状态同步Tab菜单');
    const beforeSwitch = querySql.length;
    await demoTab.click();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"] tbody tr'));
    assert.equal(querySql.length, beforeSwitch, '切换标签恢复结果，不重新查询');
    await sort.click();
    await settlePopup();
    await page.getByRole('option', { name: 'id', exact: true }).click();
    await waitClosed();
    await sort.click();
    await settlePopup();
    await page.getByRole('option', { name: '不指定排序', exact: true }).click();
    await waitClosed();
    assert.ok((await sort.innerText()).includes('不指定排序'));
    await page.getByLabel('查询名称', { exact: true }).fill('验证保存');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.getByText('查询已保存在当前浏览器').waitFor();
    const beforeOpenSaved = querySql.length;
    await page.getByRole('button', { name: '验证保存', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[aria-label="查询结果内容"] tbody tr'));
    assert.equal(querySql.length, beforeOpenSaved + 1, '打开已保存查询应执行一次');
    const sidebarSeparator = page.getByRole('separator', { name: '调整数据表与已保存查询面板高度' });
    const beforeRatio = Number(await sidebarSeparator.getAttribute('aria-valuenow'));
    const separatorBox = await sidebarSeparator.boundingBox();
    await page.mouse.move(separatorBox.x + separatorBox.width / 2, separatorBox.y);
    await page.mouse.down();
    await page.mouse.move(separatorBox.x + separatorBox.width / 2, separatorBox.y - 70, { steps: 5 });
    await page.mouse.up();
    const afterRatio = Number(await sidebarSeparator.getAttribute('aria-valuenow'));
    assert.ok(afterRatio > beforeRatio, '向上拖动应增大已保存查询面板');
    const savedToggle = page.getByRole('button', { name: '已保存查询', exact: true });
    await savedToggle.click();
    assert.equal(await savedToggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.getByLabel('已保存查询列表').count(), 0, '折叠时隐藏列表');
    await savedToggle.click();
    assert.equal(Number(await sidebarSeparator.getAttribute('aria-valuenow')), afterRatio, '展开时恢复高度');
    await page.reload();
    assert.equal(Number(await sidebarSeparator.getAttribute('aria-valuenow')), afterRatio, '面板比例刷新后恢复');
    await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem('tuskbase.queries.v1'));
        localStorage.setItem('tuskbase.queries.v1', JSON.stringify(Array.from({ length: 60 }, (_, i) => ({ ...saved[0], id: `test-${i}`, name: `很长的已保存查询名称-${i}-用于检查截断和滚动` }))));
    });
    await page.reload();
    const savedArea = page.getByLabel('已保存查询列表');
    const viewportElement = await savedArea.evaluate(element => element.querySelector('[data-base-ui-scroll-area-viewport]')?.outerHTML ?? element.innerHTML);
    assert.ok(viewportElement.includes('已保存查询名称'), '列表渲染已保存查询');
    assert.ok(await savedArea.evaluate(element => [...element.querySelectorAll('*')].some(child => child.scrollHeight > child.clientHeight + 10)), '长列表可以在面板内滚动');
    assert.deepEqual(errors, []);
    console.log('UI验证通过：Agentism外观/色调/尺寸/状态、正常字重、Tab无外框、Input清除、Select各外观与交互、工作台调用迁移');
} finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
}
