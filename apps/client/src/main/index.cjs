const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('node:path');
const { runDirect } = require('./database/direct.cjs');

// 创建窗口，保留 macOS 原生窗口控制按钮
function createWindow() {
    const win = new BrowserWindow({
        width: 1440,
        height: 900,
        titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, '../preload/index.cjs') },
    });

    if (process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
    else win.loadFile(path.join(__dirname, '../../dist/index.html'));
}

// 仅注册预先定义的数据库操作
for (const operation of ['test', 'databases', 'tables', 'columns', 'query']) {
    ipcMain.handle(`database:${operation}`, (_event, config, args) => runDirect(config, operation, args));
}

// 启动窗口并处理 macOS 重新激活
app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
        if (!BrowserWindow.getAllWindows().length) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});
