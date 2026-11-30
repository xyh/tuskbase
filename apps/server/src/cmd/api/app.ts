import express from 'express';

import { registerEndpoints } from '#server/cmd/api/views/endpoint/endpoint';
import { ValidationError } from '#server/utils/validationError';

// app 只处理API请求，前端由独立的Web服务提供
export const app = express();
app.disable('x-powered-by');

// 解析请求并注册接口
app.use(express.json({ limit: '256kb' }));
registerEndpoints(app);

// 未注册的API返回统一错误
app.use('/api', (_req, res) => {
    res.status(404).json({ error: '接口不存在' });
});

// 请求参数错误与执行错误分别返回，并隐藏数据库连接地址
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const validation = err instanceof ValidationError;
    const raw = err instanceof Error ? err.message : '请求失败';
    const message = raw.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[连接地址已隐藏]');
    res.status(validation ? 400 : 422).json({ error: validation ? '请求参数不合法' : message });
});
