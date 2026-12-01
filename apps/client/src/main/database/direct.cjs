const { Client } = require('pg');

// runDirect 每次操作使用独立连接，关闭窗口后不保留数据库连接
async function runDirect(config, operation, args = {}) {
    const client = new Client({
        host: config.host, port: config.port, database: config.database,
        user: config.username, password: config.password,
        ssl: config.ssl === 'require' ? { rejectUnauthorized: true } : false,
        connectionTimeoutMillis: 5000, statement_timeout: 15000,
    });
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
