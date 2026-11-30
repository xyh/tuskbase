import 'dotenv/config';

import { app } from '#server/cmd/api/app';
import { closePools } from '#server/infrastructure/postgres';

// 启动API服务
const port = Number(process.env.PORT || 31012);
const server = app.listen(port, () => {
    console.log(`tuskbase API: http://localhost:${port}`);
});

// 停止接收请求后关闭数据库连接池
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        server.close(() => {
            void closePools().then(() => process.exit(0));
        });
    });
}
