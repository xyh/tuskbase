import { DatabaseCatalogService } from '#server/service/databaseCatalog/main';
import { ValidationError } from '#server/utils/validationError';

import type { Endpoint } from '#server/cmd/api/views/types/endpoint';

// ColumnsEndpoint 校验请求并返回数据表字段
export const ColumnsEndpoint: Endpoint = {
    method: 'get',
    path: '/api/:id/columns',
    async handle(req, res) {
        const params = parseParams(req.query);
        const { columns, err } = await DatabaseCatalogService.listColumns(req.params.id, params.schema, params.table);
        if (err) throw new Error(err);
        res.json(columns);
    },
};

function parseParams(query: Record<string, unknown>) {
    if (typeof query.schema !== 'string' || !query.schema || typeof query.table !== 'string' || !query.table) throw new ValidationError();
    return { schema: query.schema, table: query.table };
}
