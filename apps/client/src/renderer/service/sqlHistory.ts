export interface SqlHistoryContext {
    connectionId: string;
    connectionName: string;
    database: string;
    source: 'builder' | 'raw' | 'count' | 'system' | 'transaction' | 'management';
}
export interface SqlHistoryRecord extends SqlHistoryContext {
    id: string;
    databaseKey: string;
    startedAt: number;
    sql: string;
    parameters: unknown[];
    status: 'running' | 'success' | 'error' | 'unknown';
    elapsedMs?: number;
    rowCount?: number;
    error?: string;
}

const listeners = new Set<() => void>();
let revision = 0;
let storageError = '';
let database: Promise<IDBDatabase> | undefined;
function notify() { revision++; listeners.forEach(listener => listener()); }
export const subscribeSqlHistory = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const sqlHistoryRevision = () => revision;
export const sqlHistoryStorageError = () => storageError;
function complete(transaction: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('执行记录保存失败'));
    });
}
function openHistory() {
    if (!database) database = new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('tuskbase.sql-history', 1);
        request.onupgradeneeded = () => {
            const store = request.result.createObjectStore('records', { keyPath: 'id' });
            store.createIndex('startedAt', 'startedAt');
            store.createIndex('databaseKey', 'databaseKey');
            store.createIndex('status', 'status');
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('执行记录存储被其他窗口占用'));
        request.onsuccess = () => resolve(request.result);
    }).then(async db => {
        // 上次应用中断不代表数据库已取消执行，不把遗留请求误报为成功或失败
        const transaction = db.transaction('records', 'readwrite');
        const cursor = transaction.objectStore('records').index('status').openCursor(IDBKeyRange.only('running'));
        cursor.onsuccess = () => {
            if (!cursor.result) return;
            cursor.result.update({ ...cursor.result.value, status: 'unknown', error: '应用中断，执行结果未确认' });
            cursor.result.continue();
        };
        await complete(transaction);
        return db;
    });
    return database;
}

// 记录失败不能阻止SQL执行；在记录页面显式报告存储异常，不静默删除旧记录
export async function saveSqlHistory(record: SqlHistoryRecord) {
    try {
        const db = await openHistory();
        const transaction = db.transaction('records', 'readwrite');
        transaction.objectStore('records').put({ ...record, databaseKey: JSON.stringify([record.connectionId, record.database]) });
        await complete(transaction);
        storageError = '';
    } catch {
        storageError = 'SQL 执行记录未能保存到本地';
    }
    notify();
}

export async function recordSqlExecution<T extends { rows: unknown[] }>(
    context: SqlHistoryContext, sql: string, parameters: unknown[], execute: () => Promise<T>,
): Promise<T> {
    const record: SqlHistoryRecord = {
        ...context, id: crypto.randomUUID(), databaseKey: JSON.stringify([context.connectionId, context.database]),
        sql, parameters, startedAt: Date.now(), status: 'running',
    };
    await saveSqlHistory(record);
    const start = performance.now();
    try {
        const result = await execute();
        await saveSqlHistory({ ...record, status: 'success', elapsedMs: Math.round(performance.now() - start), rowCount: result.rows.length });
        return result;
    } catch (error) {
        const interrupted = error instanceof DOMException && error.name === 'AbortError';
        await saveSqlHistory({
            ...record, status: interrupted ? 'unknown' : 'error', elapsedMs: Math.round(performance.now() - start),
            error: interrupted ? '客户端停止等待，数据库执行结果未确认' : error instanceof Error ? error.message : '查询失败',
        });
        throw error;
    }
}

export async function listSqlHistory({ databaseKey = '', since = 0, search = '', page = 0, pageSize = 50 }) {
    const db = await openHistory();
    const transaction = db.transaction('records', 'readonly');
    const store = transaction.objectStore('records');
    const rows: SqlHistoryRecord[] = [];
    const databases: { value: string; label: string }[] = [];
    const choices = store.index('databaseKey').openCursor(null, 'nextunique');
    choices.onsuccess = () => {
        const cursor = choices.result;
        if (!cursor) return;
        const record = cursor.value as SqlHistoryRecord;
        databases.push({ value: record.databaseKey, label: `${record.connectionName} / ${record.database}` });
        cursor.continue();
    };
    let matched = 0;
    let hasMore = false;
    const query = search.trim().toLowerCase();
    const request = store.index('startedAt').openCursor(IDBKeyRange.lowerBound(since), 'prev');
    request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        const record = cursor.value as SqlHistoryRecord;
        if ((!databaseKey || record.databaseKey === databaseKey) && (!query || record.sql.toLowerCase().includes(query))) {
            if (matched++ >= page * pageSize) {
                if (rows.length === pageSize) { hasMore = true; return; }
                rows.push(record);
            }
        }
        cursor.continue();
    };
    await complete(transaction);
    return { rows, databases, hasMore };
}
