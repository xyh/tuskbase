import { ConnectionService } from '#server/service/connection/main';

import type { Endpoint } from '#server/cmd/api/views/types/endpoint';

// ConnectionsEndpoint 返回可用连接的公开信息
export const ConnectionsEndpoint: Endpoint = {
    method: 'get',
    path: '/api/connections',
    handle(_req, res) {
        const { connections, err } = ConnectionService.list();
        if (err) throw new Error(err);
        res.json(connections);
    },
};
