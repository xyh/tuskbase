const { Client } = require('pg');
const { randomUUID } = require('node:crypto');

// runDirect 每次操作使用独立连接，关闭窗口后不保留数据库连接
async function runDirect(config, operation, args = {}, onRecord) {
    const client = new Client({
        host: config.host, port: config.port, database: config.database,
        user: config.username, password: config.password,
        ssl: config.ssl === 'require' ? { rejectUnauthorized: true } : false,
        connectionTimeoutMillis: 5000, statement_timeout: 15000,
    });
    if (onRecord) {
        const execute = client.query.bind(client);
        const context = args.history || {};
        client.query = async (...queryArgs) => {
            const query = queryArgs[0];
            const sql = typeof query === 'string' ? query : query.text;
            const record = {
                id: randomUUID(), startedAt: Date.now(), sql,
                parameters: (typeof query === 'string' ? queryArgs[1] : query.values) || [],
                connectionId: typeof context.connectionId === 'string' ? context.connectionId : `${config.host}:${config.port}/${config.username}`,
                connectionName: typeof context.connectionName === 'string' ? context.connectionName : `${config.host}:${config.port}`,
                database: config.database,
                source: /^(BEGIN|COMMIT)\b/i.test(sql) ? 'transaction' : operation === 'query' ? context.source || 'raw' : 'system',
                status: 'running',
            };
            onRecord(record);
            const start = performance.now();
            try {
                const result = await execute(...queryArgs);
                onRecord({ ...record, status: 'success', elapsedMs: Math.round(performance.now() - start), rowCount: result.rowCount ?? undefined });
                return result;
            } catch (error) {
                onRecord({ ...record, status: 'error', elapsedMs: Math.round(performance.now() - start), error: error.message || '查询失败' });
                throw error;
            }
        };
    }
    try {
        await client.connect();
        if (operation === 'test') return true;
        if (operation === 'databases') {
            const result = await client.query("SELECT datname AS name FROM pg_database WHERE NOT datistemplate AND datallowconn AND has_database_privilege(datname, 'CONNECT') ORDER BY datname");
            return result.rows;
        }
        if (operation === 'tables') {
            const result = await client.query(`SELECT n.nspname AS schema, c.relname AS name,
                CASE c.relkind WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized_view' WHEN 'p' THEN 'partitioned_table' ELSE 'table' END AS kind,
                CASE WHEN c.relkind = 'r' AND c.reltuples >= 0 THEN round(c.reltuples::numeric)::double precision ELSE NULL END AS "estimatedRows"
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE c.relkind IN ('r','p','v','m') AND n.nspname NOT IN ('pg_catalog','information_schema')
                AND n.nspname NOT LIKE 'pg_toast%' ORDER BY 1, 2`);
            return result.rows;
        }
        if (operation === 'columns') {
            const result = await client.query(`SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) AS type,
                NOT a.attnotnull AS nullable, EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid
                AND i.indisprimary AND a.attnum = ANY(i.indkey)) AS primary
                FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped ORDER BY a.attnum`, [args.schema, args.table]);
            return result.rows;
        }
        if (operation === 'query') {
            const start = performance.now();
            // 只读模式在数据库事务内执行，禁止修改普通数据库对象
            if (args.readOnly) await client.query('BEGIN READ ONLY');
            const result = await client.query({ text: args.sql, values: args.values, rowMode: 'array', queryMode: 'extended', types: { getTypeParser: () => value => value } });
            if (args.readOnly) await client.query('COMMIT');
            return { columns: result.fields.map(field => field.name), columnTypeOids: result.fields.map(field => field.dataTypeID), rows: result.rows.slice(0, 500), truncated: result.rows.length > 500, elapsedMs: Math.round(performance.now() - start) };
        }
        throw new Error('不支持的数据库操作');
    } finally {
        await client.end().catch(() => {});
    }
}
module.exports = { runDirect };
