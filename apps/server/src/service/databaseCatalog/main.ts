import { pool } from '#server/infrastructure/postgres';
import type { Column, Table } from '#server/model/query';

// DatabaseCatalogService 提供数据库表、视图和字段的读取能力
export class DatabaseCatalogService {
    // listColumns 按数据库连接、schema和表名读取字段
    public static async listColumns(connectionId: string, schema: string, table: string): Promise<{ columns?: Column[]; err?: string }> {
        try {
            const result = await pool(connectionId).query<Column>(
                `SELECT a.attname AS name,
                        format_type(a.atttypid, a.atttypmod) AS type,
                        NOT a.attnotnull AS nullable,
                        EXISTS (
                            SELECT 1 FROM pg_index i
                            WHERE i.indrelid = c.oid AND i.indisprimary AND a.attnum = ANY(i.indkey)
                        ) AS primary
                 FROM pg_attribute a
                 JOIN pg_class c ON c.oid = a.attrelid
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE n.nspname = $1 AND c.relname = $2
                   AND a.attnum > 0 AND NOT a.attisdropped
                 ORDER BY a.attnum`,
                [schema, table],
            );
            return { columns: result.rows };
        } catch (error) {
            return { err: error instanceof Error ? error.message : '读取数据表字段失败' };
        }
    }

    // listTables 读取指定连接中的表和视图
    public static async listTables(connectionId: string): Promise<{ tables?: Table[]; err?: string }> {
        try {
            const result = await pool(connectionId).query<Table>(
                `SELECT n.nspname AS schema, c.relname AS name,
                        CASE c.relkind WHEN 'v' THEN '视图' WHEN 'm' THEN '物化视图' ELSE '表' END AS kind,
                        CASE WHEN c.relkind = 'r' AND c.reltuples >= 0
                             THEN round(c.reltuples::numeric)::double precision
                             ELSE NULL END AS "estimatedRows"
                 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                 WHERE c.relkind IN ('r', 'p', 'v', 'm')
                   AND n.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND n.nspname NOT LIKE 'pg_toast%'
                 ORDER BY 1, 2`,
            );
            return { tables: result.rows };
        } catch (error) {
            return { err: error instanceof Error ? error.message : '读取数据表失败' };
        }
    }
}
