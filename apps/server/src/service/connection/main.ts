import { connections } from '#server/infrastructure/postgres';

// ConnectionService 提供可供界面使用的数据库连接信息
export class ConnectionService {
    // list 返回连接标识和名称，不暴露连接地址
    public static list(): { connections?: { id: string; name: string }[]; err?: string } {
        try {
            return { connections: connections().map(({ id, name }) => ({ id, name })) };
        } catch (error) {
            return { err: error instanceof Error ? error.message : '读取连接配置失败' };
        }
    }
}
