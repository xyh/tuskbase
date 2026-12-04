import { loadConnections, resolveDatabaseConnection } from '@/api/connections';
import { api } from '@/api/request';
import type { QueryResult } from '@/types/queryResult';

export interface StatisticsTarget {
    connection: string;
    database: string;
    table?: { schema: string; name: string };
}
export interface ObjectStatistics {
    tableCount?: string;
    estimatedRows: string | null;
    tableBytes: string | null;
    indexCount: string | null;
    indexBytes: string | null;
    totalBytes: string | null;
    databaseBytes?: string;
    kind?: string;
    indexes?: { name: string; bytes: string }[];
    fetchedAt: number;
}
const cache = new Map<string, ObjectStatistics>();
const pending = new Map<string, Promise<ObjectStatistics>>();
const ttl = 60_000;
function cacheKey(target: StatisticsTarget) {
    const selected = resolveDatabaseConnection(target.connection);
    // 配置变化后不复用旧服务器的缓存，缓存仅保留在内存中。
    return JSON.stringify([target, loadConnections().find(item => item.id === selected?.id)]);
}
export function cachedStatistics(target: StatisticsTarget) {
    const result = cache.get(cacheKey(target));
    return result && Date.now() - result.fetchedAt < ttl ? result : null;
}

const databaseSql = `WITH user_tables AS (
    SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
), physical AS (SELECT * FROM user_tables WHERE relkind = 'r')
SELECT json_build_object(
    'tableCount', (SELECT count(*)::text FROM user_tables WHERE NOT relispartition),
    'estimatedRows', (SELECT CASE WHEN bool_and(reltuples >= 0) IS NOT FALSE
        THEN coalesce(sum(round(reltuples::numeric)), 0)::text END FROM physical),
    'tableBytes', (SELECT coalesce(sum(pg_table_size(oid)), 0)::text FROM physical),
    'indexCount', (SELECT count(*)::text FROM pg_index i JOIN physical p ON p.oid = i.indrelid),
    'indexBytes', (SELECT coalesce(sum(pg_indexes_size(oid)), 0)::text FROM physical),
    'totalBytes', (SELECT coalesce(sum(pg_total_relation_size(oid)), 0)::text FROM physical),
    'databaseBytes', pg_database_size(current_database())::text
) AS statistics`;

// 名称使用参数，目录查询返回单个JSON，索引明细不受普通查询500行上限影响。
const tableSql = `WITH RECURSIVE target AS (
    SELECT c.oid, c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = $1 AND c.relname = $2 AND c.relkind IN ('r', 'p', 'v', 'm')
), descendants AS (
    SELECT oid FROM target
    UNION
    SELECT i.inhrelid FROM pg_inherits i JOIN descendants d ON d.oid = i.inhparent
        JOIN target t ON t.relkind = 'p'
), physical AS (
    SELECT c.* FROM descendants d JOIN pg_class c ON c.oid = d.oid WHERE c.relkind IN ('r', 'm')
), indexes AS (
    SELECT format('%I.%I', n.nspname, c.relname) AS name, pg_relation_size(c.oid)::text AS bytes
    FROM pg_index i JOIN physical p ON p.oid = i.indrelid
    JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_namespace n ON n.oid = c.relnamespace
)
SELECT json_build_object(
    'kind', t.relkind,
    'estimatedRows', CASE WHEN t.relkind <> 'v' THEN (SELECT CASE WHEN bool_and(reltuples >= 0) IS NOT FALSE
        THEN coalesce(sum(round(reltuples::numeric)), 0)::text END FROM physical) END,
    'tableBytes', CASE WHEN t.relkind <> 'v' THEN (SELECT coalesce(sum(pg_table_size(oid)), 0)::text FROM physical) END,
    'indexCount', CASE WHEN t.relkind <> 'v' THEN (SELECT count(*)::text FROM indexes) END,
    'indexBytes', CASE WHEN t.relkind <> 'v' THEN (SELECT coalesce(sum(pg_indexes_size(oid)), 0)::text FROM physical) END,
    'totalBytes', CASE WHEN t.relkind <> 'v' THEN (SELECT coalesce(sum(pg_total_relation_size(oid)), 0)::text FROM physical) END,
    'indexes', coalesce((SELECT json_agg(indexes ORDER BY name) FROM indexes), '[]'::json)
) AS statistics FROM target t`;

export async function loadStatistics(target: StatisticsTarget, refresh = false): Promise<ObjectStatistics> {
    const key = cacheKey(target);
    const cached = cachedStatistics(target);
    if (!refresh && cached) return cached;
    const running = pending.get(key);
    if (running) return running;
    const request = (async () => {
        const result = await api<QueryResult>(`/api/${target.connection}/query`, {
            method: 'POST', body: JSON.stringify({ mode: 'system', readOnly: true,
                sql: target.table ? tableSql : databaseSql,
                params: target.table ? [target.table.schema, target.table.name] : [],
            }),
        });
        const value = result.rows[0]?.[0];
        if (!value) throw new Error('对象不存在或已被删除，请刷新左侧列表');
        const data = typeof value === 'string' ? JSON.parse(value) : value;
        const stats: ObjectStatistics = { ...data, fetchedAt: Date.now() };
        cache.set(key, stats);
        return stats;
    })();
    pending.set(key, request);
    try { return await request; } finally { pending.delete(key); }
}

export function formatBytes(value: string | null | undefined) {
    if ((value === null || value === undefined)) return '不适用';
    const bytes = BigInt(value);
    const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB'];
    let unit = 0;
    let divisor = 1n;
    while (bytes >= divisor * 1024n && unit < units.length - 1) { divisor *= 1024n; unit++; }
    const tenths = (bytes * 10n + divisor / 2n) / divisor;
    return `${unit ? `${tenths / 10n}.${tenths % 10n}` : bytes} ${units[unit]}`;
}
