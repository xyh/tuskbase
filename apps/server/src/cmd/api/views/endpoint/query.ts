import { ValidationError } from '#server/utils/validationError';
import { parseBuilder } from '#server/service/query/query';
import { QueryService } from '#server/service/query/main';

import type { Endpoint } from '#server/cmd/api/views/types/endpoint';

// QueryEndpoint 解析查询请求并交由查询服务执行
export const QueryEndpoint: Endpoint = {
    method: 'post',
    path: '/api/:id/query',
    async handle(req, res) {
        const request = parseRequest(req.body);
        const { result, err } = request.mode === 'raw'
            ? await QueryService.runRaw(req.params.id, request.sql)
            : await QueryService.runBuilder(req.params.id, request.query);
        if (err) throw new Error(err);
        res.json(result);
    },
};

// 在接口边界检查请求结构
function parseRequest(body: unknown) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ValidationError();
    const data = body as Record<string, unknown>;
    if (data.mode === 'raw' && typeof data.sql === 'string') {
        const sql = data.sql.trim();
        if (sql.length > 0 && sql.length <= 100000) return { mode: 'raw' as const, sql };
    }
    if (data.mode === 'builder') return { mode: 'builder' as const, query: parseBuilder(data.query) };
    throw new ValidationError();
}
