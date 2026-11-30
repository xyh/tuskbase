import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'vite';

const require = createRequire(import.meta.url);
const config = require(path.resolve(import.meta.dirname, process.env.XCONF_PATH || './config/dev.cjs'));

export default defineConfig({
    base: `${config.env.base}/`,
    define: { CONFIG: JSON.stringify(config) },
    root: 'src/entry',
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
    build: { outDir: '../../dist', emptyOutDir: true },
    server: {
        host: '127.0.0.1',
        port: 31013,
        strictPort: true,
        proxy: { '/api': { target: 'http://127.0.0.1:31012', changeOrigin: false } },
    },
});
