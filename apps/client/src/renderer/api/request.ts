import { loadConnections, proxyRequest, resolveDatabaseConnection } from '@/api/connections';
import { compileBuilder } from '@/page/workbench/service/query';
import type { SqlHistoryContext } from '@/service/sqlHistory';
import { recordSqlExecution } from '@/service/sqlHistory';

export async function api<T>(url: string, options?: RequestInit): Promise<T> {
    const connections = loadConnections();
    if (url === '/api/connections') return connections.map(({ id, name }) => ({ id, name })) as T;
    const match = url.match(/^\/api\/([^/]+)\/(tables|columns|query)(.*)$/);
    if (!match) throw new Error('不支持的请求');
    const [, id, action, query] = match;
    const selected = resolveDatabaseConnection(id);
    const connection = connections.find(item => item.id === (selected?.id || id));
    if (!connection) throw new Error('连接不存在');
    const database = selected?.database || (connection.type === 'direct' ? connection.direct.database : connection.database);
    if (!database) throw new Error('请先选择数据库');
    const history: SqlHistoryContext = { connectionId: connection.id, connectionName: connection.name, database, source: 'system' };
    if (connection.type === 'direct') {
        const direct = { ...connection.direct, database };
        const db = window.tuskbase?.database;
        if (!db) throw new Error('数据库直连需要在 Client 中使用');
        if (action === 'tables') return await db.tables(direct, history) as T;
        if (action === 'columns') {
            const params = new URLSearchParams(query);
            return await db.columns(direct, params.get('schema') || '', params.get('table') || '', history) as T;
        }
        const body = JSON.parse(String(options?.body));
        const sql = body.mode === 'builder' || body.mode === 'count'
            ? compileBuilder(body.query, undefined, false, body.mode === 'count')
            : { text: body.sql, values: body.mode === 'system' ? body.params || [] : [] };
        return await db.query(direct, sql.text, sql.values, body.readOnly, { ...history, source: body.mode }) as T;
    }
    if (!connection.instanceId || !database) throw new Error('请在设置中编辑 Proxy 连接并选择数据库');
    const target = { instanceId: connection.instanceId, database };
    if (action === 'tables') {
        const { schemas } = await proxyRequest<{ schemas: { name: string }[] }>(connection, '/v2/schemas/list', target, options);
        const lists = await Promise.all(schemas.map(s => proxyRequest<{ tables: unknown[] }>(connection, '/v2/tables/list', { ...target, schema: s.name }, options)));
        return lists.flatMap(x => x.tables) as T;
    }
    if (action === 'columns') {
        const params = new URLSearchParams(query);
        const { columns } = await proxyRequest<{ columns: { name: string; type: string; nullable: boolean; primaryKey: boolean }[] }>(connection, '/v2/columns/list', { ...target, schema: params.get('schema'), table: params.get('table') }, options);
        return columns.map(c => ({ ...c, primary: c.primaryKey })) as T;
    }
    const body = JSON.parse(String(options?.body));
    const compiled = body.mode === 'builder' || body.mode === 'count'
        ? compileBuilder(body.query, undefined, false, body.mode === 'count')
        : { text: body.sql, values: body.mode === 'system' ? body.params || [] : [] };
    const result = await recordSqlExecution({ ...history, source: body.mode }, compiled.text, compiled.values, () =>
        proxyRequest<{ columns: { name: string; typeOid?: number }[]; rows: unknown[][]; elapsedMs: number; truncated: boolean }>(connection, '/v2/queries/execute', {
            ...target, sql: compiled.text, params: compiled.values.map((value: unknown) => ({ type: 'text', value })), readOnly: body.readOnly,
        }, options),
    );
    return { ...result, columns: result.columns.map(c => c.name), columnTypeOids: result.columns.map(c => c.typeOid) } as T;
}
