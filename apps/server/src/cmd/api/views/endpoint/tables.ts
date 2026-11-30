import { DatabaseCatalogService } from '#server/service/databaseCatalog/main';

import type { Endpoint } from '#server/cmd/api/views/types/endpoint';

// TablesEndpoint 返回指定连接中的数据表和视图
export const TablesEndpoint: Endpoint = {
    method: 'get',
    path: '/api/:id/tables',
    async handle(req, res) {
        const { tables, err } = await DatabaseCatalogService.listTables(req.params.id);
        if (err) throw new Error(err);
        res.json(tables);
    },
};
