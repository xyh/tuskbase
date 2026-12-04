import type { ConnectionConfig } from '@/types/connection';

const key = 'tuskbase.connections.v1';

// 本地配置包含明文凭据，迁移旧 Proxy 配置时保留已有连接
export function loadConnections(): ConnectionConfig[] {
    try {
        const stored = localStorage.getItem(key);
        if (stored) {
            const data = JSON.parse(stored);
            return Array.isArray(data) ? data.map((item: ConnectionConfig & { remoteId?: string }) => item.type === 'proxy' && !item.instanceId
                ? { ...item, instanceId: item.remoteId || '', database: item.database || '' }
                : item) : [];
        }
        const previous = JSON.parse(localStorage.getItem('tuskbase.proxy.v1') || 'null');
        if (previous?.url && previous?.token) {
            return [{ id: crypto.randomUUID(), name: 'Proxy', type: 'proxy', url: previous.url, token: previous.token, instanceId: '', database: '' }];
        }
    } catch { /* 配置损坏时回退到空列表 */ }
    return [];
}
export function saveConnections(items: ConnectionConfig[]) {
    localStorage.setItem(key, JSON.stringify(items));
}

export interface ProxyExecution {
    database: string;
    sql: string;
    elapsedMs: number;
    status: 'success' | 'error' | 'unknown';
}
export class ProxyRequestError extends Error {
    constructor(message: string, public code: string, public status: number, public execution?: ProxyExecution) {
        super(message);
    }
}

export async function proxyRequest<T>(
    connection: Extract<ConnectionConfig, { type: 'proxy' }>, path: string,
    body: Record<string, unknown> = {}, options?: Pick<RequestInit, 'signal'>,
): Promise<T> {
    const base = new URL(connection.url);
    if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) {
        throw new Error('Proxy 必须使用 HTTPS，本机开发除外');
    }
    const response = await fetch(`${connection.url.replace(/\/$/, '')}${path}`, {
        ...options, method: 'POST', body: JSON.stringify(body), headers: { 'Authorization': `Bearer ${connection.token}`, 'Content-Type': 'application/json' },
    });
    const result = await response.json();
    if (!response.ok || result?.ok !== true) {
        const error = result?.error;
        const message = response.status === 404 && path === '/v2/info'
            ? '当前 Proxy 尚未支持协议 2.0，请同步升级 Proxy' : error?.payload?.trim() || error?.message || 'Proxy 请求失败';
        throw new ProxyRequestError(message, error?.key || 'UNKNOWN', response.status);
    }
    return result.data as T;
}

// 激活连接标识同时包含实例配置和实际数据库
export function databaseConnectionId(id: string, database: string): string {
    return encodeURIComponent(JSON.stringify([id, database]));
}
export function resolveDatabaseConnection(value: string): { id: string; database: string } | null {
    try {
        const data = JSON.parse(decodeURIComponent(value));
        if (Array.isArray(data) && data.length === 2 && data.every(x => typeof x === 'string' && x)) return { id: data[0], database: data[1] };
    } catch { /* 兼容旧版连接标识 */ }
    const old = loadConnections().find(item => item.id === value);
    const database = old?.type === 'direct' ? old.direct.database : old?.database;
    return old && database ? { id: old.id, database } : null;
}
export async function discoverDatabases(connection: ConnectionConfig): Promise<{ name: string }[]> {
    if (connection.type === 'direct') {
        if (!window.tuskbase) throw new Error('数据库直连需要在 Client 中使用');
        return window.tuskbase.database.databases({ ...connection.direct, database: connection.direct.database || 'postgres' }, {
            connectionId: connection.id, connectionName: connection.name, database: connection.direct.database || 'postgres', source: 'system',
        });
    }
    if (!connection.instanceId) throw new Error('请在设置中选择 Proxy 实例');
    const result = await proxyRequest<{ databases: { name: string }[] }>(connection, '/v2/databases/list', { instanceId: connection.instanceId });
    return result.databases;
}
