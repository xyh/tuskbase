import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { app } from '../src/cmd/api/app.js';
import { closePools, pool } from '../src/infrastructure/postgres.js';
const url = process.env.TUSKBASE_TEST_DATABASE_URL;
test('真实 PostgreSQL 查询与只读边界', { skip: !url }, async () => {
    process.env.DATABASE_URL = url;
    delete process.env.DATABASE_CONNECTIONS;
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const post = async (body: unknown) => {
        const r = await fetch(base + '/api/local/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        return { status: r.status, body: (await r.json()) as any };
    };
    try {
        await pool('local').query(
            'CREATE TABLE IF NOT EXISTS tuskbase_test_rows(id integer PRIMARY KEY,name text,active boolean,info jsonb); TRUNCATE tuskbase_test_rows; INSERT INTO tuskbase_test_rows SELECT n,\'item-\'||n,true,\'{"tag":"demo"}\'::jsonb FROM generate_series(1,605) n',
        );
        const cs = (await (await fetch(base + '/api/connections')).json()) as any;
        assert.equal(cs[0].url, undefined);
        await pool('local').query('ANALYZE tuskbase_test_rows');
        const tables = (await (await fetch(base + '/api/local/tables')).json()) as any;
        const table = tables.find((t: { name: string }) => t.name === 'tuskbase_test_rows');
        assert.equal(table.estimatedRows, 605);
        const columns = (await (await fetch(base + '/api/local/columns?schema=public&table=tuskbase_test_rows')).json()) as any;
        assert.equal(columns[0].primary, true);
        const built = await post({
            mode: 'builder',
            query: {
                schema: 'public',
                table: 'tuskbase_test_rows',
                filters: [{ column: 'name', operator: 'contains', value: 'item-60' }],
                orderBy: 'id',
            },
        });
        assert.equal(built.status, 200);
        assert.equal(built.body.rows.length, 7);
        const raw = await post({
            mode: 'raw',
            sql: 'SELECT id AS same, name AS same FROM tuskbase_test_rows ORDER BY id;',
        });
        assert.equal(raw.status, 200);
        assert.equal(raw.body.rows.length, 500);
        assert.equal(raw.body.truncated, true);
        assert.deepEqual(raw.body.columns, ['same', 'same']);
        assert.equal(raw.body.rows[0][0], 1);
        const write = await post({
            mode: 'raw',
            sql: 'WITH gone AS (DELETE FROM tuskbase_test_rows RETURNING *) SELECT * FROM gone',
        });
        assert.equal(write.status, 422);
        const multi = await post({
            mode: 'raw',
            sql: 'SELECT 1; COMMIT; DELETE FROM tuskbase_test_rows;',
        });
        assert.equal(multi.status, 422);
        const invalid = await post({
            mode: 'builder',
            query: { schema: 'public', table: 'tuskbase_test_rows', columns: ['missing'] },
        });
        assert.equal(invalid.status, 422);
        const bad = await post({ mode: 'raw', sql: '' });
        assert.equal(bad.status, 400);
        const recover = await post({ mode: 'raw', sql: 'SELECT count(*) FROM tuskbase_test_rows' });
        assert.equal(recover.body.rows[0][0], '605');
        const origin = await fetch(base + '/api/local/query', {
            method: 'POST',
            headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'raw', sql: 'SELECT 1' }),
        });
        assert.equal(origin.status, 200);
    } finally {
        server.close();
        await closePools();
    }
});
