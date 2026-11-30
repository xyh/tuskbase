import pg from 'pg';
import type { QueryResult } from '#server/model/query';
export function connections() {
    const result = process.env.DATABASE_CONNECTIONS
        ? parseConnections(JSON.parse(process.env.DATABASE_CONNECTIONS))
        : process.env.DATABASE_URL
          ? [{ id: 'local', name: '本地 PostgreSQL', url: process.env.DATABASE_URL }]
          : [];
    if (new Set(result.map((c) => c.id)).size !== result.length) throw new Error('连接标识不能重复');
    return result;
}
const pools = new Map<string, pg.Pool>();
export function pool(id: string) {
    const config = connections().find((c) => c.id === id);
    if (!config) throw new Error('未配置该数据库连接');
    let p = pools.get(id);
    if (!p) {
        p = new pg.Pool({
            connectionString: config.url,
            max: 4,
            connectionTimeoutMillis: 5000,
            idleTimeoutMillis: 30000,
            statement_timeout: 15000,
            application_name: 'tuskbase',
        });
        p.on('error', () => console.error('数据库空闲连接异常'));
        pools.set(id, p);
    }
    return p;
}
// 游标在数据库端限制结果获取量；只读事务与超时不依赖 SQL 关键字判断。
export async function execute(id: string, text: string, values: unknown[] = []): Promise<QueryResult> {
    const client = await pool(id).connect();
    const start = performance.now();
    try {
        await client.query('BEGIN READ ONLY');
        await client.query("SET LOCAL statement_timeout = '15s'");
        await client.query("SET LOCAL lock_timeout = '2s'");
        await client.query("SET LOCAL idle_in_transaction_session_timeout = '20s'");
        // 扩展查询协议拒绝多语句，避免原始 SQL 提前结束只读事务。
        await client.query({
            text: 'DECLARE tuskbase_result NO SCROLL CURSOR FOR ' + text,
            values,
            queryMode: 'extended',
        } as pg.QueryConfig);
        const result = await client.query({
            text: 'FETCH FORWARD 501 FROM tuskbase_result',
            rowMode: 'array',
        });
        return {
            columns: result.fields.map((f) => f.name),
            rows: result.rows.slice(0, 500),
            truncated: result.rows.length > 500,
            elapsedMs: Math.round(performance.now() - start),
        };
    } finally {
        try {
            await client.query('ROLLBACK');
            client.release();
        } catch {
            client.release(true);
        }
    }
}
export async function closePools() {
    await Promise.all([...pools.values()].map((p) => p.end()));
}

// 校验环境配置，避免无效连接进入连接池
function parseConnections(input: unknown): { id: string; name: string; url: string }[] {
    if (!Array.isArray(input)) throw new Error('数据库连接配置不合法');
    return input.map((item) => {
        if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(item.id)
            || typeof item.name !== 'string' || !item.name || typeof item.url !== 'string' || !item.url) {
            throw new Error('数据库连接配置不合法');
        }
        return { id: item.id, name: item.name, url: item.url };
    });
}
