import { execute } from '#server/infrastructure/postgres';
import type { QueryResult } from '#server/model/query';
import { DatabaseCatalogService } from '#server/service/databaseCatalog/main';
import { compileBuilder } from '#server/service/query/query';
import type { Builder } from '#server/service/query/query';

// QueryService 提供只读SQL与结构化查询的执行能力
export class QueryService {
    // runRaw 执行用户提供的只读SQL
    public static async runRaw(connectionId: string, sql: string): Promise<{ result?: QueryResult; err?: string }> {
        try {
            return { result: await execute(connectionId, sql) };
        } catch (error) {
            return { err: error instanceof Error ? error.message : '执行SQL查询失败' };
        }
    }

    // runBuilder 使用实际字段白名单编译并执行结构化查询
    public static async runBuilder(connectionId: string, query: Builder): Promise<{ result?: QueryResult; err?: string }> {
        const { columns, err } = await DatabaseCatalogService.listColumns(connectionId, query.schema, query.table);
        if (err) return { err };
        if (!columns?.length) return { err: '数据表不存在或没有可查询字段' };

        try {
            const compiled = compileBuilder(query, columns.map((field) => field.name));
            return { result: await execute(connectionId, compiled.text, compiled.values) };
        } catch (error) {
            return { err: error instanceof Error ? error.message : '执行结构化查询失败' };
        }
    }
}
