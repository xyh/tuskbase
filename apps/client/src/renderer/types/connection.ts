import type { SqlHistoryContext, SqlHistoryRecord } from '@/service/sqlHistory';

export type DirectConfig = { host: string; port: number; database: string; username: string; password: string; ssl: 'disable' | 'require' };
export type ConnectionConfig =
    | { id: string; name: string; type: 'direct'; direct: DirectConfig }
    | { id: string; name: string; type: 'proxy'; url: string; token: string; instanceId: string; database: string };

declare global {
    interface Window {
        tuskbase?: {
            database: {
                test(config: DirectConfig): Promise<boolean>;
                databases(config: DirectConfig, history?: SqlHistoryContext): Promise<{ name: string }[]>;
                tables(config: DirectConfig, history?: SqlHistoryContext): Promise<unknown[]>;
                columns(config: DirectConfig, schema: string, table: string, history?: SqlHistoryContext): Promise<unknown[]>;
                query(config: DirectConfig, sql: string, values: unknown[], readOnly: boolean, history?: SqlHistoryContext): Promise<unknown>;
            };
            navigation?: { onSqlHistory(listener: () => void): () => void };
            history?: { onRecord(listener: (record: SqlHistoryRecord) => void): () => void };
        };
    }
}
