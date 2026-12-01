#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

# 启动 Renderer 开发服务
NODE_ENV=development XCONF_PATH=./config/dev.cjs ./node_modules/.bin/vite &
vite_pid=$!
cleanup() {
    kill "$vite_pid" 2>/dev/null || true
    wait "$vite_pid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

# 等待服务就绪，再启动 Electron
attempt=0
while ! curl -fsS http://127.0.0.1:31013/ >/dev/null 2>&1; do
    if ! kill -0 "$vite_pid" 2>/dev/null; then
        echo 'Renderer 开发服务启动失败' >&2
        exit 1
    fi
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 100 ]; then
        echo '等待 Renderer 开发服务超时' >&2
        exit 1
    fi
    sleep 0.1
done
VITE_DEV_SERVER_URL=http://127.0.0.1:31013 ./node_modules/.bin/electron .
