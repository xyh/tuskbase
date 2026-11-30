import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBuilder, compileBuilder, quote } from '../src/service/query/query.js';
const base = { schema: 'public', table: 'orders' };
test('标识符引用与参数化值', () => {
    const r = compileBuilder({ ...base, filters: [{ column: 'name', operator: 'eq', value: "' OR 1=1 --" }] }, ['name']);
    assert.deepEqual(r.values, ["' OR 1=1 --"]);
    assert.ok(r.text.includes('"name" = $1'));
    assert.ok(!r.text.includes('OR 1=1'));
    assert.equal(quote('a"b'), '"a""b"');
});
test('组合条件、空值与排序', () => {
    const r = compileBuilder(
        {
            ...base,
            logic: 'OR',
            filters: [
                { column: 'id', operator: 'gte', value: '10' },
                { column: 'name', operator: 'isNull' },
            ],
            orderBy: 'id',
            direction: 'DESC',
            limit: 20,
            offset: 40,
        },
        ['id', 'name'],
    );
    assert.ok(r.text.includes('OR "name" IS NULL'));
    assert.ok(r.text.includes('ORDER BY "id" DESC'));
    assert.ok(r.text.endsWith('LIMIT 20 OFFSET 40'));
    assert.deepEqual(r.values, ['10']);
});
test('拒绝不存在字段和不合法边界', () => {
    assert.throws(() => compileBuilder({ ...base, columns: ['missing'] }, ['id']));
    for (const patch of [{ limit: 501 }, { limit: 0 }, { offset: -1 }, { logic: 'x' }, { direction: 'DROP' }, { filters: [{ column: 'id', operator: 'oops' }] }])
        assert.throws(() => parseBuilder({ ...base, ...patch }));
});
test('包含查询转义通配符', () => {
    const r = compileBuilder({
        ...base,
        filters: [{ column: 'name', operator: 'contains', value: '20%_' }],
    });
    assert.deepEqual(r.values, ['%20\\%\\_%']);
});
test('转 Raw SQL 不替换标识符或参数值中的占位符', () => {
    const q = {
        schema: 'public',
        table: '$1',
        filters: [
            { column: '$2', operator: 'eq', value: "x'\\$2" },
            { column: 'name', operator: 'eq', value: 'second' },
        ],
    };
    const raw = compileBuilder(q, undefined, true);
    assert.ok(raw.text.includes('FROM "public"."$1"'));
    assert.ok(raw.text.includes("\"$2\" = E'x''\\\\$2'"));
    assert.ok(raw.text.includes('"name" = E\'second\''));
});
