import type { ProxyExecution } from '@/api/connections';
import { proxyRequest, ProxyRequestError } from '@/api/connections';
import type { SqlHistoryContext } from '@/service/sqlHistory';
import { saveSqlHistory } from '@/service/sqlHistory';
import type { ConnectionConfig } from '@/types/connection';

export interface InstanceDatabase {
    name: string;
    owner: string;
    encoding: string | null;
    canConnect: boolean;
    canDelete: boolean;
}
export interface InstanceInfo {
    currentUser: string;
    canCreateDatabase: boolean;
    maxIdentifierLength: number;
    databases: InstanceDatabase[];
    maintenanceDatabase: string;
    supportsDatabaseCreation?: boolean;
    supportsDatabaseDeletion?: boolean;
}

// 一个JSON结果承载直连目录，不受普通查询最多返回500行的限制。
const instanceSql = `SELECT json_build_object(
    'currentUser', current_user,
    'canCreateDatabase', COALESCE((SELECT rolcreatedb OR rolsuper FROM pg_roles WHERE rolname = current_user), false),
    'maxIdentifierLength', current_setting('max_identifier_length')::integer,
    'databases', COALESCE((SELECT json_agg(database_info ORDER BY database_info.name) FROM (
        SELECT d.datname AS name, pg_get_userbyid(d.datdba) AS owner, pg_encoding_to_char(d.encoding) AS encoding,
            d.datallowconn AND has_database_privilege(d.oid, 'CONNECT') AS "canConnect",
            d.datname <> current_database() AND (pg_has_role(current_user, d.datdba, 'USAGE')
                OR (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)) AS "canDelete"
        FROM pg_database d WHERE NOT d.datistemplate
    ) database_info), '[]'::json)
) AS instance`;

async function queryDirectInstance(connection: Extract<ConnectionConfig, { type: 'direct' }>, database: string, sql: string, readOnly: boolean) {
    if (!window.tuskbase) throw new Error('实例直连管理需要在 Client 中使用');
    const history: SqlHistoryContext = { connectionId: connection.id, connectionName: connection.name, database, source: 'management' };
    return await window.tuskbase.database.query({ ...connection.direct, database }, sql, [], readOnly, history) as { rows: unknown[][] };
}

export async function inspectInstance(connection: ConnectionConfig, preferredDatabase?: string): Promise<InstanceInfo> {
    if (connection.type === 'proxy') {
        const protocol = await proxyRequest<{ protocolVersion: string; capabilities?: { instanceManagement?: boolean; databaseDeletion?: boolean } }>(connection, '/v2/info');
        if (protocol.protocolVersion?.split('.')[0] !== '2') throw new Error('Proxy 协议版本不兼容，请升级至协议 2.0');
        if (!protocol.capabilities?.instanceManagement) throw new Error('当前 Proxy 不支持实例管理');
        const info = await proxyRequest<InstanceInfo>(connection, '/v2/instances/inspect', { instanceId: connection.instanceId });
        validateInstanceInfo(info);
        if (!info.maintenanceDatabase) throw new Error('Proxy 未返回维护数据库信息');
        return { ...info, supportsDatabaseCreation: true, supportsDatabaseDeletion: protocol.capabilities.databaseDeletion === true };
    }
    const database = preferredDatabase || connection.direct.database || 'postgres';
    const result = await queryDirectInstance(connection, database, instanceSql, true);
    const value = result.rows[0]?.[0];
    const info = (typeof value === 'string' ? JSON.parse(value) : value) as InstanceInfo | undefined;
    validateInstanceInfo(info);
    return { ...info, maintenanceDatabase: database, supportsDatabaseCreation: true, supportsDatabaseDeletion: true };
}

function validateInstanceInfo(info: InstanceInfo | undefined): asserts info is InstanceInfo {
    if (!info || typeof info.currentUser !== 'string' || typeof info.canCreateDatabase !== 'boolean'
        || !Array.isArray(info.databases) || !Number.isInteger(info.maxIdentifierLength) || info.maxIdentifierLength < 1) {
        throw new Error('实例返回的数据库信息无效');
    }
}

export function databaseNameError(name: string, maxBytes: number) {
    if (!name.trim()) return '请输入数据库名称';
    if (name.includes('\0')) return '数据库名称不能包含空字符';
    if (new TextEncoder().encode(name).length > maxBytes) return `数据库名称不能超过 ${maxBytes} 个 UTF-8 字节`;
    return '';
}

export async function createInstanceDatabase(connection: ConnectionConfig, info: InstanceInfo, input: string) {
    const name = input.trim();
    const invalid = databaseNameError(name, info.maxIdentifierLength);
    if (invalid) throw new Error(invalid);
    if (!info.canCreateDatabase) throw new Error('当前数据库用户没有创建数据库的权限');
    if (info.databases.some(item => item.name === name)) throw new Error('已存在同名数据库');
    if (connection.type === 'proxy') {
        if (!info.supportsDatabaseCreation) throw new Error('当前 Proxy 不支持创建数据库');
        return proxyDatabaseOperation(connection, 'create', name);
    }
    await queryDirectInstance(connection, info.maintenanceDatabase, `CREATE DATABASE ${quoteIdentifier(name)}`, false);
    return name;
}

export async function deleteInstanceDatabase(connection: ConnectionConfig, info: InstanceInfo, name: string) {
    const invalid = databaseNameError(name, info.maxIdentifierLength);
    if (invalid) throw new Error(invalid);
    if (name === info.maintenanceDatabase) throw new Error('不能删除当前维护数据库');
    if (!info.databases.find(item => item.name === name)?.canDelete) throw new Error('当前数据库用户没有删除该数据库的权限');
    if (connection.type === 'proxy') {
        if (!info.supportsDatabaseDeletion) throw new Error('当前 Proxy 不支持删除数据库');
        return proxyDatabaseOperation(connection, 'delete', name);
    }
    // 不使用FORCE或IF EXISTS，不终止其他会话，也不自动重试。
    await queryDirectInstance(connection, info.maintenanceDatabase, `DROP DATABASE ${quoteIdentifier(name)}`, false);
    return name;
}

function quoteIdentifier(name: string) { return `"${name.replaceAll('"', '""')}"`; }

async function proxyDatabaseOperation(connection: Extract<ConnectionConfig, { type: 'proxy' }>, operation: 'create' | 'delete', name: string) {
    const startedAt = Date.now();
    try {
        const result = await proxyRequest<{ database: { name: string }; execution: ProxyExecution }>(connection,
            `/v2/databases/${operation}`, { instanceId: connection.instanceId, database: name });
        await recordManagementExecution(connection, result.execution, startedAt);
        return result.database.name;
    } catch (error) {
        if (error instanceof ProxyRequestError && error.execution) await recordManagementExecution(connection, error.execution, startedAt, error.message);
        if (error instanceof TypeError || error instanceof SyntaxError || error instanceof ProxyRequestError && (error.execution?.status === 'unknown' || error.status === 504)) {
            throw new Error(`请求中断或超时，${operation === 'create' ? '创建' : '删除'}结果未确认，请刷新数据库列表检查；未自动重试`);
        }
        throw error;
    }
}

async function recordManagementExecution(connection: ConnectionConfig, execution: ProxyExecution, startedAt: number, error?: string) {
    // 只记录Proxy回报的实际SQL，不根据客户端请求推测服务端语句。
    await saveSqlHistory({
        id: crypto.randomUUID(), connectionId: connection.id, connectionName: connection.name,
        database: execution.database, databaseKey: JSON.stringify([connection.id, execution.database]), source: 'management',
        sql: execution.sql, parameters: [], status: execution.status, startedAt, elapsedMs: execution.elapsedMs, error,
    });
}
