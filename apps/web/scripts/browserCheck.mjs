import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
    await page.goto('http://127.0.0.1:31013');
    await page.getByRole('button', { name: 'tuskbase_test_rows', exact: true }).click();
    await page.getByText('100 行', { exact: false }).waitFor();
    await page.getByLabel('条件关系').click();
    await page.getByRole('option', { name: '任一满足' }).click();
    await page.getByLabel('查询名称').fill('测试查询');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.getByText('查询已保存在当前浏览器').waitFor();
    await page.getByRole('button', { name: '结构', exact: true }).click();
    await page.getByText('jsonb', { exact: true }).waitFor();
    await page.getByRole('button', { name: '数据', exact: true }).click();
    await page.getByRole('button', { name: '下一页' }).click();
    await page.getByRole('cell', { name: 'item-101', exact: true }).waitFor();
    await page.getByRole('button', { name: '＋ 添加条件', exact: true }).click();
    await page.getByLabel('条件 1 运算符').click();
    await page.getByRole('option', { name: '大于等于', exact: true }).click();
    await page.getByLabel('条件 1 值').fill('600');
    await page.getByRole('button', { name: '▷ 运行' }).click();
    await page.getByRole('cell', { name: 'item-600', exact: true }).waitFor();
    await page.getByRole('button', { name: '转为 Raw SQL ↗', exact: true }).click();
    assert.ok((await page.getByLabel('SQL 编辑器').inputValue()).includes('E\'600\''));
    await page.getByRole('button', { name: '▷ 运行' }).click();
    await page.getByRole('cell', { name: 'item-600', exact: true }).waitFor();
    await page.getByLabel('SQL 编辑器').fill('SELECT 42 AS answer');
    await page.getByRole('button', { name: '▷ 运行' }).click();
    await page.getByRole('cell', { name: '42', exact: true }).waitFor();
    await page.setViewportSize({ width: 850, height: 900 });
    assert.deepEqual(errors, []);
    console.log('浏览器验证通过：库表、数据、结构、分页、保存、Base UI 选择器、Raw SQL、窄屏。');
} finally {
    await browser.close();
}
