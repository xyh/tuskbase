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
    const popupFrame = popup.locator('..');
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
    await page.goto(base + '/ui');
    await page.waitForURL('**/ui/button');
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
    assert.equal((await page.goto(base + '/ui/select')).status(), 200);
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
    await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        let body;
        if (path === '/api/connections') body = [{ id: 'mock', name: '模拟连接' }];
        if (path.endsWith('/tables')) body = [
            { schema: 'public', name: 'demo_rows', kind: '表' },
            ...Array.from({ length: 100 }, (_, i) => ({ schema: 'public', name: `table_${i}`, kind: '表' })),
        ];
        if (path.endsWith('/columns')) body = [{ name: 'id', type: 'integer', nullable: false, primary: true }];
        if (path.endsWith('/query')) body = { columns: ['id'], rows: [[1]], elapsedMs: 1, truncated: false };
        await route.fulfill({ json: body });
    });
    await page.goto(base + '/');
    await page.getByLabel('数据库连接', { exact: true }).getByText('模拟连接', { exact: true }).waitFor();
    const tree = page.getByRole('navigation', { name: '数据表' });
    const viewport = tree.locator('..').locator('..');
    const schema = page.getByRole('button', { name: 'public', exact: true });
    await page.getByRole('button', { name: 'table_0', exact: true }).waitFor();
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
    await page.getByRole('button', { name: '运行', exact: true }).waitFor();
    const sort = page.getByLabel('排序字段', { exact: true });
    await sort.getByText('不指定排序', { exact: true }).waitFor();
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
    assert.deepEqual(errors, []);
    console.log('UI验证通过：Agentism外观/色调/尺寸/状态、正常字重、Tab无外框、Input清除、Select各外观与交互、工作台调用迁移');
} finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
}
