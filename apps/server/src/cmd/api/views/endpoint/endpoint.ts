import type { Express } from 'express';

import { ColumnsEndpoint } from './columns.js';
import { ConnectionsEndpoint } from './connections.js';
import type { Endpoint } from '#server/cmd/api/views/types/endpoint';
import { QueryEndpoint } from './query.js';
import { TablesEndpoint } from './tables.js';

const endpoints: Endpoint[] = [ConnectionsEndpoint, TablesEndpoint, ColumnsEndpoint, QueryEndpoint];

// registerEndpoints 集中注册接口，异常由Express统一错误处理中间件处理
export function registerEndpoints(app: Express) {
    for (const endpoint of endpoints) app[endpoint.method](endpoint.path, endpoint.handle);
}
