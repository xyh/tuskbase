import type { Request, Response } from 'express';
import type { ParamsFlatDictionary } from 'express-serve-static-core';

// Endpoint 定义单个HTTP接口的注册信息和请求处理入口
export interface Endpoint {
    method: 'get' | 'post';
    path: string;
    handle(req: Request<ParamsFlatDictionary>, res: Response): Promise<void> | void;
}
