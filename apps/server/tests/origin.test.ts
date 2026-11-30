import assert from 'node:assert/strict';
import { test } from 'node:test';
import http from 'node:http';

import { app } from '../src/cmd/api/app.js';

test('接口不限制请求来源或Host', async () => {
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    try {
        const address = server.address();
        if (!address || typeof address === 'string') throw new Error('监听地址不可用');
        const base = `http://127.0.0.1:${address.port}`;
        const post = (headers: Record<string, string>) => fetch(`${base}/api/local/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...headers },
            body: JSON.stringify({ mode: 'raw', sql: '' }),
        });
        // 参数错误说明请求已进入接口，无需连接数据库
        assert.equal((await post({ Origin: base })).status, 400);
        assert.equal((await post({})).status, 400);
        assert.equal((await post({ Origin: 'https://example.com' })).status, 400);
        assert.equal((await post({ Origin: 'http://127.0.0.1:31013' })).status, 400);
        assert.equal((await post({ Origin: `https://127.0.0.1:${address.port}`, 'X-Forwarded-Proto': 'https' })).status, 400);
        assert.equal((await fetch(`${base}/api/connections`, { headers: { Origin: 'https://example.com' } })).status, 200);
        const hostStatus = await new Promise<number | undefined>((resolve, reject) => {
            http.get(`${base}/api/connections`, { headers: { Host: 'example.com' } }, (response) => {
                response.resume();
                resolve(response.statusCode);
            }).on('error', reject);
        });
        assert.equal(hostStatus, 200);
    } finally {
        await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
});
